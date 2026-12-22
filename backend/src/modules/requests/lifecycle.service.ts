import { Injectable } from "@nestjs/common";
import { Role, Status } from "@prisma/client";
import { z } from "zod";
import { fail, policy, str, text } from "../../core";
export const transitionDto = z
  .object({
    version: z.number().int().positive(),
    changeReason: str.optional(),
    remark: text.optional(),
    visible: z.boolean().default(false),
  })
  .strict();
const transitions = {
  acknowledge: "RECEIVED",
  forward: "FORWARDED",
  process: "PROCESSED",
  cancel: "CANCELLED",
  remark: null,
} as const;
type Action = keyof typeof transitions;
const allowed: Record<Status, Action[]> = {
  SUBMITTED: ["cancel", "acknowledge", "remark"],
  RECEIVED: ["forward", "process", "remark"],
  FORWARDED: ["process", "remark"],
  CANCELLED: [],
  PROCESSED: [],
};
@Injectable()
export class LifecycleService {
  next(
    current: { status: Status; version: number },
    actor: Role,
    config: z.infer<typeof policy>,
    requested: string,
    input: z.infer<typeof transitionDto>,
  ): Status {
    if (!Object.hasOwn(transitions, requested)) fail();
    const action = requested as Action;
    const { version, changeReason, remark } = input;
    if (
      actor === "LAWYER" &&
      (action !== "cancel" || !config.allowCancel || remark)
    )
      fail(403);
    if (
      actor === "CLERK" &&
      (action === "cancel" || !config[action] || (remark && !config.remark))
    )
      fail(403);
    if (
      (action === "cancel" && !changeReason) ||
      (action === "remark" && !remark)
    )
      fail();
    if (
      version !== current.version ||
      !allowed[current.status].includes(action)
    )
      fail(409);
    return transitions[action] ?? current.status;
  }
}
