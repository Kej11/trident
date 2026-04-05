import type { Transition, Variants } from "motion/react";

export const easeStandard = [0.22, 1, 0.36, 1] as const;

export const motionTransitions = {
  micro: {
    duration: 0.18,
    ease: easeStandard,
  } satisfies Transition,
  smooth: {
    duration: 0.24,
    ease: easeStandard,
  } satisfies Transition,
  layout: {
    type: "spring",
    stiffness: 360,
    damping: 32,
    mass: 0.86,
  } satisfies Transition,
} as const;

export const toastVariants: Variants = {
  hidden: {
    opacity: 0,
    y: -10,
    scale: 0.985,
    filter: "blur(4px)",
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: "blur(0px)",
    transition: motionTransitions.smooth,
  },
  exit: {
    opacity: 0,
    y: -12,
    scale: 0.98,
    filter: "blur(2px)",
    transition: motionTransitions.micro,
  },
};

export const revealVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 8,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: motionTransitions.smooth,
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: motionTransitions.micro,
  },
};

export const disclosureVariants: Variants = {
  hidden: {
    opacity: 0,
    height: 0,
    y: -4,
  },
  visible: {
    opacity: 1,
    height: "auto",
    y: 0,
    transition: {
      ...motionTransitions.smooth,
      when: "beforeChildren",
      staggerChildren: 0.035,
      delayChildren: 0.02,
    },
  },
  exit: {
    opacity: 0,
    height: 0,
    y: -4,
    transition: motionTransitions.micro,
  },
};

export const listItemVariants: Variants = {
  hidden: {
    opacity: 0,
    y: 6,
  },
  visible: {
    opacity: 1,
    y: 0,
    transition: motionTransitions.smooth,
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: motionTransitions.micro,
  },
};
