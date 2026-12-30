export const WINDOW_MS = 24 * 60 * 60 * 1000;

export interface FollowUpInput {
  lastCustomerAt: number | null;
  lastBusinessAt: number | null;
  now: number;
  followUpAfterMs: number;
  windowMs?: number;
}

export interface FollowUpResult {
  due: boolean;
  windowOpen: boolean;
  windowClosesAt: number | null;
  reason: string;
}

export function evaluateFollowUp(input: FollowUpInput): FollowUpResult {
  const windowMs = input.windowMs ?? WINDOW_MS;
  if (input.lastCustomerAt == null) {
    return {
      due: false,
      windowOpen: false,
      windowClosesAt: null,
      reason: "No customer message yet. The assistant is reply-only.",
    };
  }

  const windowClosesAt = input.lastCustomerAt + windowMs;
  const windowOpen = input.now <= windowClosesAt;

  if (!windowOpen) {
    return {
      due: false,
      windowOpen: false,
      windowClosesAt,
      reason: "The 24-hour customer-care window has closed.",
    };
  }

  if (input.lastBusinessAt == null || input.lastBusinessAt < input.lastCustomerAt) {
    return {
      due: false,
      windowOpen: true,
      windowClosesAt,
      reason: "The customer spoke last, so a follow-up is not due.",
    };
  }

  const quietFor = input.now - input.lastBusinessAt;
  if (quietFor < input.followUpAfterMs) {
    return {
      due: false,
      windowOpen: true,
      windowClosesAt,
      reason: "The customer has not been quiet long enough yet.",
    };
  }

  return {
    due: true,
    windowOpen: true,
    windowClosesAt,
    reason: "The business sent last, the customer is quiet, and the chat is still inside the 24-hour window.",
  };
}

export interface ReplyGateInput {
  hasCustomerMessage: boolean;
  assistantPaused: boolean;
  windowOpen: boolean;
}

export interface ReplyGateResult {
  allowed: boolean;
  reason: string;
}

export function canAssistantReply(input: ReplyGateInput): ReplyGateResult {
  if (!input.hasCustomerMessage) {
    return {
      allowed: false,
      reason: "Reply-only rule: the assistant never starts a conversation.",
    };
  }
  if (input.assistantPaused) {
    return {
      allowed: false,
      reason: "Owner takeover is active. Resume the assistant to continue.",
    };
  }
  if (!input.windowOpen) {
    return {
      allowed: false,
      reason: "The 24-hour window is closed, so a free-form reply is not sent.",
    };
  }
  return { allowed: true, reason: "Inbound customer message is eligible for a reply." };
}

export function detectLanguage(text: string): "en" | "ur-Latn" {
  const sample = text.toLowerCase();
  const markers = [
    "kya",
    "hai",
    "hain",
    "kitna",
    "kitne",
    "mujhe",
    "chahiye",
    "assalam",
    "salaam",
    "bhej",
    "tasveer",
    "shukriya",
    "nahi",
    "nahin",
    "haan",
    "qeemat",
    "dikhao",
    "batao",
    "mein",
    "ke liye",
    "karna",
    "chahti",
    "chahta",
  ];
  return markers.some((marker) => sample.includes(marker)) ? "ur-Latn" : "en";
}
