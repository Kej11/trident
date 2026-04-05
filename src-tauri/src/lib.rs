use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Deserialize, Serialize)]
struct OpenAiRequestMessage {
    content: String,
    role: String,
}

#[derive(Serialize)]
struct OpenAiChatRequest {
    model: String,
    messages: Vec<OpenAiRequestMessage>,
    stream: bool,
}

#[derive(Deserialize)]
struct OpenAiModelList {
    data: Vec<OpenAiModel>,
}

#[derive(Deserialize)]
struct OpenAiModel {
    id: String,
}

#[derive(Deserialize)]
struct OpenAiStreamChunk {
    choices: Vec<OpenAiStreamChoice>,
}

#[derive(Deserialize)]
struct OpenAiStreamChoice {
    delta: Option<OpenAiStreamDelta>,
}

#[derive(Deserialize)]
struct OpenAiStreamDelta {
    content: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ModelServerCheck {
    default_model_id: String,
    endpoint_url: String,
    model_count: usize,
    server_url: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ChatStreamEvent {
    content: Option<String>,
    error: Option<String>,
    request_id: String,
    #[serde(rename = "type")]
    type_name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GatewayChatHistoryRaw {
    messages: Vec<GatewayChatHistoryMessageRaw>,
    session_key: String,
    thinking_level: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GatewayChatHistory {
    messages: Vec<GatewayChatHistoryMessage>,
    session_key: String,
    thinking_level: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GatewayChatHistoryMessageRaw {
    content: Option<Vec<GatewayChatHistoryPart>>,
    is_error: Option<bool>,
    role: String,
    timestamp: Option<u64>,
    tool_call_id: Option<String>,
    tool_name: Option<String>,
    #[serde(rename = "__openclaw")]
    openclaw_meta: Option<GatewayChatHistoryMeta>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GatewayChatHistoryMessage {
    content: Vec<GatewayChatHistoryPart>,
    id: String,
    is_error: Option<bool>,
    role: String,
    timestamp: Option<u64>,
    tool_call_id: Option<String>,
    tool_name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GatewayChatHistoryMeta {
    id: Option<String>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct GatewayChatHistoryPart {
    arguments: Option<Value>,
    id: Option<String>,
    name: Option<String>,
    text: Option<String>,
    #[serde(rename = "type")]
    type_name: String,
}

#[derive(Default)]
struct ChatStreamController {
    active_requests: Mutex<HashMap<String, tokio::sync::oneshot::Sender<()>>>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenClawAgentSettings {
    active_agent_id: String,
    agents_md: String,
    config_path: String,
    configured: bool,
    gateway_url: String,
    heartbeat_every: String,
    heartbeat_isolated_session: bool,
    heartbeat_light_context: bool,
    heartbeat_md: String,
    heartbeat_prompt: String,
    heartbeat_target: String,
    runtime_status: String,
    soul_md: String,
    status_message: String,
    workspace_path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenClawModelCost {
    cache_read: u64,
    cache_write: u64,
    input: u64,
    output: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenClawProviderModel {
    context_window: u64,
    cost: OpenClawModelCost,
    id: String,
    input: Vec<String>,
    max_tokens: u64,
    name: String,
    reasoning: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenClawProviderConfig {
    api: String,
    api_key: String,
    base_url: String,
    models: Vec<OpenClawProviderModel>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenClawAgentsDefaultsModel {
    primary: String,
}

#[derive(Serialize)]
struct OpenClawAgentAlias {
    alias: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenClawHeartbeatConfig {
    every: String,
    isolated_session: bool,
    light_context: bool,
    prompt: String,
    target: String,
}

#[derive(Serialize)]
struct OpenClawAgentDefaults {
    heartbeat: OpenClawHeartbeatConfig,
    model: OpenClawAgentsDefaultsModel,
    models: std::collections::BTreeMap<String, OpenClawAgentAlias>,
    workspace: String,
}

#[derive(Serialize)]
struct OpenClawAgentListEntry {
    default: bool,
    id: String,
}

#[derive(Serialize)]
struct OpenClawAgentsConfig {
    defaults: OpenClawAgentDefaults,
    list: Vec<OpenClawAgentListEntry>,
}

#[derive(Serialize)]
struct OpenClawModelsConfig {
    mode: String,
    providers: std::collections::BTreeMap<String, OpenClawProviderConfig>,
}

#[derive(Serialize)]
struct OpenClawGatewayAuthConfig {
    mode: String,
}

#[derive(Serialize)]
struct OpenClawGatewayHttpEndpointConfig {
    enabled: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenClawGatewayHttpEndpointsConfig {
    chat_completions: OpenClawGatewayHttpEndpointConfig,
}

#[derive(Serialize)]
struct OpenClawGatewayHttpConfig {
    endpoints: OpenClawGatewayHttpEndpointsConfig,
}

#[derive(Serialize)]
struct OpenClawGatewayConfig {
    auth: OpenClawGatewayAuthConfig,
    bind: String,
    http: OpenClawGatewayHttpConfig,
    mode: String,
    port: u16,
}

#[derive(Serialize)]
struct OpenClawConfigFile {
    agents: OpenClawAgentsConfig,
    gateway: OpenClawGatewayConfig,
    models: OpenClawModelsConfig,
}

fn normalize_server_url(url: &str) -> Result<String, String> {
    let trimmed = url.trim();

    if trimmed.is_empty() {
        return Err("Enter the LM Studio server URL first.".to_string());
    }

    let parsed_url = Url::parse(trimmed)
        .map_err(|_| "Enter a valid server URL, including http:// or https://.".to_string())?;

    if parsed_url.scheme() != "http" && parsed_url.scheme() != "https" {
        return Err("Use an http:// or https:// server URL.".to_string());
    }

    if parsed_url.path() != "/" && !parsed_url.path().is_empty() {
        return Err(
            "Use the LM Studio server root URL, for example http://127.0.0.1:1234."
                .to_string(),
        );
    }

    let mut normalized_url = parsed_url.clone();
    normalized_url.set_path("");
    normalized_url.set_query(None);
    normalized_url.set_fragment(None);

    Ok(normalized_url.to_string().trim_end_matches('/').to_string())
}

fn build_http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|error| format!("Could not prepare the connection check. {error}"))
}

fn build_streaming_http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|error| format!("Could not prepare the chat stream. {error}"))
}

fn emit_chat_stream(
    app: &AppHandle,
    request_id: &str,
    type_name: &str,
    content: Option<String>,
    error: Option<String>,
) -> Result<(), String> {
    app.emit(
        "chat-stream",
        ChatStreamEvent {
            content,
            error,
            request_id: request_id.to_string(),
            type_name: type_name.to_string(),
        },
    )
    .map_err(|emit_error| format!("Could not deliver the chat stream update. {emit_error}"))
}

fn collect_stream_data(frame: &str) -> Option<String> {
    let payload = frame
        .lines()
        .filter_map(|line| line.strip_prefix("data:").map(str::trim_start))
        .collect::<Vec<_>>()
        .join("\n");

    if payload.is_empty() {
        return None;
    }

    Some(payload)
}

fn openclaw_empty_reply_message() -> String {
    "OpenClaw finished without any assistant text. This usually means the agent run failed before the model could answer. Check the Agent runtime and LM Studio context settings.".to_string()
}

fn register_chat_stream_request(
    controller: &State<'_, ChatStreamController>,
    request_id: &str,
) -> Result<tokio::sync::oneshot::Receiver<()>, String> {
    let (cancel_tx, cancel_rx) = tokio::sync::oneshot::channel::<()>();
    let mut active_requests = controller
        .active_requests
        .lock()
        .map_err(|_| "Scribe could not prepare the local stream state.".to_string())?;

    if let Some(existing_request) = active_requests.remove(request_id) {
        let _ = existing_request.send(());
    }

    active_requests.insert(request_id.to_string(), cancel_tx);

    Ok(cancel_rx)
}

fn clear_chat_stream_request(
    controller: &State<'_, ChatStreamController>,
    request_id: &str,
) -> Result<(), String> {
    let mut active_requests = controller
        .active_requests
        .lock()
        .map_err(|_| "Scribe could not update the local stream state.".to_string())?;

    active_requests.remove(request_id);

    Ok(())
}

async fn fetch_model_server_check(url: &str) -> Result<ModelServerCheck, String> {
    let server_url = normalize_server_url(url)?;
    let endpoint_url = format!("{server_url}/v1/models");

    let client = build_http_client()?;

    let response = client
        .get(&endpoint_url)
        .send()
        .await
        .map_err(|error| format!("Could not reach the server. {error}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "The server responded with {} from /v1/models.",
            response.status()
        ));
    }

    let payload: OpenAiModelList = response
        .json()
        .await
        .map_err(|_| {
            "The server responded, but not with an OpenAI-compatible model list from /v1/models."
                .to_string()
        })?;

    let model_ids = payload
        .data
        .into_iter()
        .filter_map(|model| {
            let trimmed = model.id.trim().to_string();

            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed)
            }
        })
        .collect::<Vec<_>>();

    let default_model_id = model_ids
        .first()
        .cloned()
        .ok_or_else(|| "LM Studio responded, but no models are currently available.".to_string())?;

    let model_count = model_ids.len();

    Ok(ModelServerCheck {
        default_model_id,
        endpoint_url,
        model_count,
        server_url,
    })
}

fn openclaw_home_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "Could not determine the Scribe app data directory.".to_string())?;

    Ok(app_data_dir.join("openclaw"))
}

fn openclaw_config_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(openclaw_home_dir(app)?.join("openclaw.json"))
}

fn default_openclaw_workspace_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(openclaw_home_dir(app)?.join("workspace"))
}

fn build_gateway_probe_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(3))
        .timeout(Duration::from_secs(4))
        .build()
        .map_err(|error| format!("Could not prepare the OpenClaw runtime check. {error}"))
}

fn ensure_object<'a>(map: &'a mut Map<String, Value>, key: &str) -> &'a mut Map<String, Value> {
    let value = map
        .entry(key.to_string())
        .or_insert_with(|| Value::Object(Map::new()));

    if !value.is_object() {
        *value = Value::Object(Map::new());
    }

    value.as_object_mut().expect("value initialized as object")
}

fn enable_openclaw_chat_completions(config_json: &mut Value) -> Result<bool, String> {
    let root = config_json.as_object_mut().ok_or_else(|| {
        "OpenClaw config must contain a JSON object at the top level.".to_string()
    })?;
    let gateway = ensure_object(root, "gateway");
    let http = ensure_object(gateway, "http");
    let endpoints = ensure_object(http, "endpoints");
    let chat_completions = ensure_object(endpoints, "chatCompletions");
    let already_enabled = chat_completions
        .get("enabled")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    if already_enabled {
        return Ok(false);
    }

    chat_completions.insert("enabled".to_string(), Value::Bool(true));

    Ok(true)
}

fn ensure_openclaw_chat_completions_enabled(app: &AppHandle) -> Result<(), String> {
    let config_path = openclaw_config_path(app)?;

    if !config_path.exists() {
        return Ok(());
    }

    let config_content = fs::read_to_string(&config_path)
        .map_err(|error| format!("Could not read {}. {error}", config_path.display()))?;
    let mut config_json: Value = serde_json::from_str(&config_content)
        .map_err(|error| format!("Could not parse {}. {error}", config_path.display()))?;

    if !enable_openclaw_chat_completions(&mut config_json)? {
        return Ok(());
    }

    let serialized = serde_json::to_string_pretty(&config_json)
        .map_err(|error| format!("Could not serialize the OpenClaw config. {error}"))?;
    fs::write(&config_path, serialized)
        .map_err(|error| format!("Could not write {}. {error}", config_path.display()))
}

fn read_text_file(path: &Path) -> String {
    fs::read_to_string(path).unwrap_or_default()
}

fn write_text_file(path: &Path, content: &str) -> Result<(), String> {
    fs::write(path, content).map_err(|error| format!("Could not write {}. {error}", path.display()))
}

fn parse_active_agent_id(config: &Value) -> String {
    config
        .get("agents")
        .and_then(|value| value.get("list"))
        .and_then(Value::as_array)
        .and_then(|agents| {
            agents
                .iter()
                .find(|agent| {
                    agent
                        .get("default")
                        .and_then(Value::as_bool)
                        .unwrap_or(false)
                })
                .and_then(|agent| agent.get("id").and_then(Value::as_str))
                .map(ToString::to_string)
                .or_else(|| {
                    agents
                        .first()
                        .and_then(|agent| agent.get("id").and_then(Value::as_str))
                        .map(ToString::to_string)
                })
        })
        .unwrap_or_else(|| "main".to_string())
}

fn parse_workspace_path(config: &Value, fallback_path: &Path) -> String {
    config
        .get("agents")
        .and_then(|value| value.get("defaults"))
        .and_then(|value| value.get("workspace"))
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| fallback_path.display().to_string())
}

fn parse_heartbeat_string(config: &Value, key: &str, fallback: &str) -> String {
    config
        .get("agents")
        .and_then(|value| value.get("defaults"))
        .and_then(|value| value.get("heartbeat"))
        .and_then(|value| value.get(key))
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .map(ToString::to_string)
        .unwrap_or_else(|| fallback.to_string())
}

fn parse_heartbeat_bool(config: &Value, key: &str, fallback: bool) -> bool {
    config
        .get("agents")
        .and_then(|value| value.get("defaults"))
        .and_then(|value| value.get("heartbeat"))
        .and_then(|value| value.get(key))
        .and_then(Value::as_bool)
        .unwrap_or(fallback)
}

async fn probe_openclaw_runtime(gateway_url: &str) -> Result<bool, String> {
    let normalized_gateway_url = normalize_server_url(gateway_url)?;
    let client = build_gateway_probe_client()?;

    match client.get(&normalized_gateway_url).send().await {
        Ok(response) => Ok(response.status().is_success() || response.status().as_u16() == 401),
        Err(_) => Ok(false),
    }
}

fn build_local_model_alias(model_id: &str) -> String {
    let compact = model_id.replace(['-', '_'], " ");
    let trimmed = compact.trim();

    if trimmed.is_empty() {
        "Local".to_string()
    } else {
        trimmed.to_string()
    }
}

fn default_soul_md() -> &'static str {
    "# SOUL\n\nScribe manages this OpenClaw runtime as a local desktop agent.\nStay precise, calm, and workspace-aware.\n"
}

fn default_agents_md() -> &'static str {
    "# AGENTS\n\n- Prefer direct, local execution.\n- Keep edits minimal and reversible.\n- Treat this workspace as the primary operating context.\n"
}

fn default_heartbeat_md() -> &'static str {
    "# HEARTBEAT\n\nUse this space for recurring reminders, lightweight checks, or maintenance context.\n"
}

fn gateway_log_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(openclaw_home_dir(app)?.join("gateway.log"))
}

fn extract_command_error(output: std::process::Output) -> String {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();

    if !stderr.is_empty() {
        stderr
    } else if !stdout.is_empty() {
        stdout
    } else {
        "OpenClaw returned a non-zero exit code.".to_string()
    }
}

fn openclaw_command(app: &AppHandle, args: &[&str]) -> Result<Command, String> {
    let mut command = Command::new("openclaw");

    command.args(args);
    command.env("OPENCLAW_STATE_DIR", openclaw_home_dir(app)?);
    command.env("OPENCLAW_CONFIG_PATH", openclaw_config_path(app)?);

    Ok(command)
}

fn validate_openclaw_config(app: &AppHandle) -> Result<(), String> {
    let output = openclaw_command(app, &["config", "validate"])?
        .output()
        .map_err(|error| format!("Could not validate the OpenClaw config. {error}"))?;

    if output.status.success() {
        return Ok(());
    }

    Err(extract_command_error(output))
}

fn gateway_history_message_id(
    message: &GatewayChatHistoryMessageRaw,
    index: usize,
) -> String {
    message
        .openclaw_meta
        .as_ref()
        .and_then(|meta| meta.id.clone())
        .filter(|id| !id.trim().is_empty())
        .or_else(|| {
            message
                .tool_call_id
                .as_ref()
                .filter(|id| !id.trim().is_empty())
                .map(|id| format!("tool-{id}"))
        })
        .unwrap_or_else(|| format!("history-{index}"))
}

#[tauri::command]
async fn check_model_server(url: String) -> Result<ModelServerCheck, String> {
    fetch_model_server_check(&url).await
}

#[tauri::command]
async fn initialize_openclaw_agent_runtime(
    app: AppHandle,
    model_url: String,
) -> Result<OpenClawAgentSettings, String> {
    let model_server = fetch_model_server_check(&model_url).await?;
    let openclaw_home = openclaw_home_dir(&app)?;
    let config_path = openclaw_config_path(&app)?;
    let workspace_path = default_openclaw_workspace_path(&app)?;
    let provider_id = "local".to_string();
    let model_ref = format!("{provider_id}/{}", model_server.default_model_id);
    let mut aliases = std::collections::BTreeMap::new();
    aliases.insert(
        model_ref.clone(),
        OpenClawAgentAlias {
            alias: "Local".to_string(),
        },
    );
    let mut providers = std::collections::BTreeMap::new();
    providers.insert(
        provider_id,
        OpenClawProviderConfig {
            api: "openai-completions".to_string(),
            api_key: "scribe-local".to_string(),
            base_url: format!("{}/v1", model_server.server_url),
            models: vec![OpenClawProviderModel {
                context_window: 200_000,
                cost: OpenClawModelCost {
                    cache_read: 0,
                    cache_write: 0,
                    input: 0,
                    output: 0,
                },
                id: model_server.default_model_id.clone(),
                input: vec!["text".to_string()],
                max_tokens: 8_192,
                name: build_local_model_alias(&model_server.default_model_id),
                reasoning: false,
            }],
        },
    );

    fs::create_dir_all(&openclaw_home).map_err(|error| {
        format!(
            "Could not prepare Scribe’s OpenClaw runtime directory at {}. {error}",
            openclaw_home.display()
        )
    })?;
    fs::create_dir_all(&workspace_path).map_err(|error| {
        format!(
            "Could not prepare the OpenClaw workspace at {}. {error}",
            workspace_path.display()
        )
    })?;

    write_text_file(&workspace_path.join("SOUL.md"), default_soul_md())?;
    write_text_file(&workspace_path.join("AGENTS.md"), default_agents_md())?;
    write_text_file(&workspace_path.join("HEARTBEAT.md"), default_heartbeat_md())?;

    let config = OpenClawConfigFile {
        agents: OpenClawAgentsConfig {
            defaults: OpenClawAgentDefaults {
                heartbeat: OpenClawHeartbeatConfig {
                    every: String::new(),
                    isolated_session: false,
                    light_context: true,
                    prompt: String::new(),
                    target: "none".to_string(),
                },
                model: OpenClawAgentsDefaultsModel {
                    primary: model_ref,
                },
                models: aliases,
                workspace: workspace_path.display().to_string(),
            },
            list: vec![OpenClawAgentListEntry {
                default: true,
                id: "main".to_string(),
            }],
        },
        gateway: OpenClawGatewayConfig {
            auth: OpenClawGatewayAuthConfig {
                mode: "none".to_string(),
            },
            bind: "loopback".to_string(),
            http: OpenClawGatewayHttpConfig {
                endpoints: OpenClawGatewayHttpEndpointsConfig {
                    chat_completions: OpenClawGatewayHttpEndpointConfig { enabled: true },
                },
            },
            mode: "local".to_string(),
            port: 18_789,
        },
        models: OpenClawModelsConfig {
            mode: "merge".to_string(),
            providers,
        },
    };

    let serialized = serde_json::to_string_pretty(&config)
        .map_err(|error| format!("Could not serialize the OpenClaw config. {error}"))?;
    fs::write(&config_path, serialized)
        .map_err(|error| format!("Could not write {}. {error}", config_path.display()))?;

    load_openclaw_agent_settings(app).await
}

#[tauri::command]
async fn start_openclaw_agent_runtime(app: AppHandle) -> Result<OpenClawAgentSettings, String> {
    let config_path = openclaw_config_path(&app)?;

    if !config_path.exists() {
        return Err("Create the OpenClaw runtime before starting it.".to_string());
    }

    ensure_openclaw_chat_completions_enabled(&app)?;
    validate_openclaw_config(&app)?;

    let log_path = gateway_log_path(&app)?;

    if let Some(parent) = log_path.parent() {
        fs::create_dir_all(parent).map_err(|error| {
            format!(
                "Could not prepare the OpenClaw log directory at {}. {error}",
                parent.display()
            )
        })?;
    }

    let stdout_log = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|error| format!("Could not open {}. {error}", log_path.display()))?;
    let stderr_log = stdout_log
        .try_clone()
        .map_err(|error| format!("Could not prepare the OpenClaw log stream. {error}"))?;

    openclaw_command(&app, &["gateway", "--force", "run"])?
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout_log))
        .stderr(Stdio::from(stderr_log))
        .spawn()
        .map_err(|error| {
            format!(
                "Could not start the OpenClaw Gateway. {error}. Scribe is currently using the global `openclaw` CLI, so make sure it is installed and reachable in the app environment."
            )
        })?;

    for _ in 0..12 {
        if probe_openclaw_runtime("http://127.0.0.1:18789").await? {
            return load_openclaw_agent_settings(app).await;
        }

        std::thread::sleep(Duration::from_millis(500));
    }

    Err(format!(
        "OpenClaw started, but the Gateway did not come online yet. Check {} for runtime logs.",
        log_path.display()
    ))
}

#[tauri::command]
async fn load_openclaw_agent_settings(app: AppHandle) -> Result<OpenClawAgentSettings, String> {
    let config_path = openclaw_config_path(&app)?;
    let default_workspace_path = default_openclaw_workspace_path(&app)?;
    let gateway_url = "http://127.0.0.1:18789".to_string();

    if !config_path.exists() {
        return Ok(OpenClawAgentSettings {
            active_agent_id: "main".to_string(),
            agents_md: String::new(),
            config_path: config_path.display().to_string(),
            configured: false,
            gateway_url,
            heartbeat_every: String::new(),
            heartbeat_isolated_session: false,
            heartbeat_light_context: true,
            heartbeat_md: String::new(),
            heartbeat_prompt: String::new(),
            heartbeat_target: "none".to_string(),
            runtime_status: "not_configured".to_string(),
            soul_md: String::new(),
            status_message:
                "OpenClaw is not configured for Scribe yet. The app expects an app-managed runtime root inside Application Support."
                    .to_string(),
            workspace_path: default_workspace_path.display().to_string(),
        });
    }

    ensure_openclaw_chat_completions_enabled(&app)?;

    let config_content = fs::read_to_string(&config_path)
        .map_err(|error| format!("Could not read {}. {error}", config_path.display()))?;
    let config_json: Value = serde_json::from_str(&config_content)
        .map_err(|error| format!("Could not parse {}. {error}", config_path.display()))?;
    let workspace_path = PathBuf::from(parse_workspace_path(&config_json, &default_workspace_path));
    let runtime_reachable = probe_openclaw_runtime(&gateway_url).await.unwrap_or(false);
    let runtime_status = if runtime_reachable {
        "reachable"
    } else {
        "offline"
    };
    let status_message = if runtime_reachable {
        "OpenClaw Gateway responded for this app-managed runtime."
    } else {
        "OpenClaw is configured for Scribe, but the local Gateway did not respond. Start the runtime, then refresh this panel."
    };

    Ok(OpenClawAgentSettings {
        active_agent_id: parse_active_agent_id(&config_json),
        agents_md: read_text_file(&workspace_path.join("AGENTS.md")),
        config_path: config_path.display().to_string(),
        configured: true,
        gateway_url,
        heartbeat_every: parse_heartbeat_string(&config_json, "every", ""),
        heartbeat_isolated_session: parse_heartbeat_bool(
            &config_json,
            "isolatedSession",
            false,
        ),
        heartbeat_light_context: parse_heartbeat_bool(&config_json, "lightContext", true),
        heartbeat_md: read_text_file(&workspace_path.join("HEARTBEAT.md")),
        heartbeat_prompt: parse_heartbeat_string(&config_json, "prompt", ""),
        heartbeat_target: parse_heartbeat_string(&config_json, "target", "none"),
        runtime_status: runtime_status.to_string(),
        soul_md: read_text_file(&workspace_path.join("SOUL.md")),
        status_message: status_message.to_string(),
        workspace_path: workspace_path.display().to_string(),
    })
}

#[tauri::command]
async fn save_openclaw_agent_settings(
    app: AppHandle,
    settings: OpenClawAgentSettings,
) -> Result<OpenClawAgentSettings, String> {
    let config_path = PathBuf::from(&settings.config_path);

    if !config_path.exists() {
        return Err(
            "OpenClaw is not configured yet. Run openclaw onboard before saving agent settings."
                .to_string(),
        );
    }

    let config_content = fs::read_to_string(&config_path)
        .map_err(|error| format!("Could not read {}. {error}", config_path.display()))?;
    let mut config_json: Value = serde_json::from_str(&config_content)
        .map_err(|error| format!("Could not parse {}. {error}", config_path.display()))?;
    let root = config_json
        .as_object_mut()
        .ok_or_else(|| format!("{} must contain a JSON object at the top level.", config_path.display()))?;
    let agents = ensure_object(root, "agents");
    let defaults = ensure_object(agents, "defaults");
    let heartbeat = ensure_object(defaults, "heartbeat");

    heartbeat.insert(
        "every".to_string(),
        Value::String(settings.heartbeat_every.trim().to_string()),
    );
    heartbeat.insert(
        "target".to_string(),
        Value::String(settings.heartbeat_target.trim().to_string()),
    );
    heartbeat.insert(
        "prompt".to_string(),
        Value::String(settings.heartbeat_prompt.trim().to_string()),
    );
    heartbeat.insert(
        "lightContext".to_string(),
        Value::Bool(settings.heartbeat_light_context),
    );
    heartbeat.insert(
        "isolatedSession".to_string(),
        Value::Bool(settings.heartbeat_isolated_session),
    );

    let workspace_path = PathBuf::from(&settings.workspace_path);
    defaults.insert(
        "workspace".to_string(),
        Value::String(workspace_path.display().to_string()),
    );

    enable_openclaw_chat_completions(&mut config_json)?;

    fs::create_dir_all(&workspace_path).map_err(|error| {
        format!(
            "Could not prepare the OpenClaw workspace at {}. {error}",
            workspace_path.display()
        )
    })?;
    write_text_file(&workspace_path.join("SOUL.md"), &settings.soul_md)?;
    write_text_file(&workspace_path.join("AGENTS.md"), &settings.agents_md)?;
    write_text_file(&workspace_path.join("HEARTBEAT.md"), &settings.heartbeat_md)?;

    let serialized = serde_json::to_string_pretty(&config_json)
        .map_err(|error| format!("Could not serialize the OpenClaw config. {error}"))?;
    fs::write(&config_path, serialized)
        .map_err(|error| format!("Could not write {}. {error}", config_path.display()))?;

    load_openclaw_agent_settings(app).await
}

#[tauri::command]
fn load_gateway_chat_history(
    app: AppHandle,
    session_key: String,
) -> Result<GatewayChatHistory, String> {
    let trimmed_session_key = session_key.trim();

    if trimmed_session_key.is_empty() {
        return Err("Scribe could not resolve a Gateway session for this thread.".to_string());
    }

    let params = serde_json::json!({
        "sessionKey": trimmed_session_key,
    })
    .to_string();

    let output = openclaw_command(
        &app,
        &[
            "gateway",
            "call",
            "chat.history",
            "--json",
            "--params",
            params.as_str(),
        ],
    )?
    .output()
    .map_err(|error| format!("Could not load the Gateway transcript history. {error}"))?;

    if !output.status.success() {
        return Err(extract_command_error(output));
    }

    let raw_history: GatewayChatHistoryRaw = serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("Could not parse the Gateway transcript history. {error}"))?;

    Ok(GatewayChatHistory {
        messages: raw_history
            .messages
            .into_iter()
            .enumerate()
            .map(|(index, message)| {
                let id = gateway_history_message_id(&message, index);
                let content = message.content.unwrap_or_default();

                GatewayChatHistoryMessage {
                    content,
                    id,
                    is_error: message.is_error,
                    role: message.role,
                    timestamp: message.timestamp,
                    tool_call_id: message.tool_call_id,
                    tool_name: message.tool_name,
                }
            })
            .collect(),
        session_key: raw_history.session_key,
        thinking_level: raw_history.thinking_level,
    })
}

#[tauri::command]
async fn start_gateway_chat_stream(
    app: AppHandle,
    controller: State<'_, ChatStreamController>,
    agent_id: String,
    gateway_url: String,
    request_id: String,
    session_key: String,
    messages: Vec<OpenAiRequestMessage>,
) -> Result<(), String> {
    if session_key.trim().is_empty() {
        return Err("Scribe could not resolve a Gateway session for this thread.".to_string());
    }

    if messages.is_empty() {
        return Err("Add a message before sending.".to_string());
    }

    let normalized_gateway_url = normalize_server_url(&gateway_url)?;
    let endpoint_url = format!("{normalized_gateway_url}/v1/chat/completions");
    let model_target = if agent_id.trim().is_empty() {
        "openclaw/default".to_string()
    } else {
        format!("openclaw/{}", agent_id.trim())
    };

    let client = build_streaming_http_client()?;
    let mut cancel_rx = register_chat_stream_request(&controller, &request_id)?;
    let response = tokio::select! {
        _ = &mut cancel_rx => {
            clear_chat_stream_request(&controller, &request_id)?;
            emit_chat_stream(&app, &request_id, "cancelled", None, None)?;
            return Ok(());
        }
        result = client
            .post(&endpoint_url)
            .header("x-openclaw-message-channel", "webchat")
            .header("x-openclaw-session-key", session_key.trim())
            .json(&OpenAiChatRequest {
                model: model_target.clone(),
                messages,
                stream: true,
            })
            .send() => result
            .map_err(|error| format!("Could not reach the OpenClaw Gateway chat endpoint. {error}"))?
    };

    if !response.status().is_success() {
        clear_chat_stream_request(&controller, &request_id)?;
        let status = response.status();
        let response_text = response.text().await.unwrap_or_default();
        let response_detail = response_text.trim();

        if status.as_u16() == 404 {
            return Err(
                "The OpenClaw chat API is not enabled on the Gateway yet. Restart the Agent runtime so Scribe can enable /v1/chat/completions."
                    .to_string(),
            );
        }

        return Err(format!(
            "The Gateway responded with {} from /v1/chat/completions.{}",
            status,
            if response_detail.is_empty() {
                String::new()
            } else {
                format!(" {response_detail}")
            }
        ));
    }

    emit_chat_stream(&app, &request_id, "thinking", None, None)?;

    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    let mut full_content = String::new();
    let mut emitted_done = false;

    loop {
        let next_chunk = tokio::select! {
            _ = &mut cancel_rx => {
                clear_chat_stream_request(&controller, &request_id)?;
                emit_chat_stream(
                    &app,
                    &request_id,
                    "cancelled",
                    if full_content.trim().is_empty() {
                        None
                    } else {
                        Some(full_content.trim().to_string())
                    },
                    None,
                )?;

                return Ok(());
            }
            item = stream.next() => item,
        };

        let Some(chunk_result) = next_chunk else {
            break;
        };

        let chunk = match chunk_result {
            Ok(chunk) => chunk,
            Err(error) => {
                clear_chat_stream_request(&controller, &request_id)?;
                emit_chat_stream(
                    &app,
                    &request_id,
                    "error",
                    None,
                    Some(format!("The Gateway stream was interrupted. {error}")),
                )?;

                return Ok(());
            }
        };

        buffer.push_str(&String::from_utf8_lossy(&chunk).replace("\r\n", "\n"));

        while let Some(boundary_index) = buffer.find("\n\n") {
            let frame = buffer[..boundary_index].trim().to_string();
            buffer = buffer[boundary_index + 2..].to_string();

            if frame.is_empty() {
                continue;
            }

            let Some(payload) = collect_stream_data(&frame) else {
                continue;
            };

            if payload == "[DONE]" {
                emitted_done = true;

                if full_content.trim().is_empty() {
                    emit_chat_stream(
                        &app,
                        &request_id,
                        "error",
                        None,
                    Some(openclaw_empty_reply_message()),
                )?;
                } else {
                    emit_chat_stream(
                        &app,
                        &request_id,
                        "done",
                        Some(full_content.trim().to_string()),
                        None,
                    )?;
                }

                break;
            }

            let parsed_chunk: OpenAiStreamChunk = match serde_json::from_str(&payload) {
                Ok(parsed_chunk) => parsed_chunk,
                Err(_) => {
                    emit_chat_stream(
                        &app,
                        &request_id,
                        "error",
                        None,
                        Some(
                            "The Gateway responded, but not with an OpenAI-compatible stream."
                                .to_string(),
                        ),
                    )?;

                    clear_chat_stream_request(&controller, &request_id)?;
                    return Ok(());
                }
            };

            let delta = parsed_chunk
                .choices
                .into_iter()
                .filter_map(|choice| choice.delta.and_then(|delta| delta.content))
                .collect::<String>();

            if delta.is_empty() {
                continue;
            }

            full_content.push_str(&delta);

            emit_chat_stream(&app, &request_id, "delta", Some(delta), None)?;
        }

        if emitted_done {
            break;
        }
    }

    clear_chat_stream_request(&controller, &request_id)?;

    if !emitted_done {
        if full_content.trim().is_empty() {
            emit_chat_stream(
                &app,
                &request_id,
                "error",
                None,
                Some(openclaw_empty_reply_message()),
            )?;
        } else {
            emit_chat_stream(
                &app,
                &request_id,
                "done",
                Some(full_content.trim().to_string()),
                None,
            )?;
        }
    }

    Ok(())
}

#[tauri::command]
fn cancel_gateway_chat_stream(
    controller: State<'_, ChatStreamController>,
    request_id: String,
) -> Result<bool, String> {
    let mut active_requests = controller
        .active_requests
        .lock()
        .map_err(|_| "Scribe could not update the local stream state.".to_string())?;

    let Some(cancel_tx) = active_requests.remove(&request_id) else {
        return Ok(false);
    };

    let _ = cancel_tx.send(());

    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ChatStreamController::default())
        .invoke_handler(tauri::generate_handler![
            check_model_server,
            initialize_openclaw_agent_runtime,
            load_openclaw_agent_settings,
            load_gateway_chat_history,
            save_openclaw_agent_settings,
            start_openclaw_agent_runtime,
            start_gateway_chat_stream,
            cancel_gateway_chat_stream
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
