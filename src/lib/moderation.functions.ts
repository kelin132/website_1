import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { moderationStatus, updateModerationConsent } from "./moderation.server";

export const getModerationStatus = createServerFn({ method: "GET" }).handler(() => moderationStatus());
export const setModerationConsent = createServerFn({ method: "POST" })
  .validator((data) => z.object({ allowed: z.boolean() }).parse(data))
  .handler(({ data }) => updateModerationConsent(data.allowed));
