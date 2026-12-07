import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const fetchGiveawayBoard = createServerFn({ method: "GET" }).handler(
  async () => {
    const { fetchGiveawayBoard } = await import("./giveaways.server");
    return fetchGiveawayBoard();
  },
);

export const createGiveaway = createServerFn({ method: "POST" })
  .validator((data) =>
    z
      .object({
        reward: z.string().trim().min(1).max(120),
        endsAt: z.string().datetime(),
      })
      .strict()
      .parse(data),
  )
  .handler(({ data }) =>
    import("./giveaways.server").then(({ createGiveaway }) =>
      createGiveaway(data),
    ),
  );

export const joinGiveaway = createServerFn({ method: "POST" })
  .validator((data) =>
    z
      .object({ giveawayId: z.string().min(1).max(80) })
      .strict()
      .parse(data),
  )
  .handler(({ data }) =>
    import("./giveaways.server").then(({ joinGiveaway }) =>
      joinGiveaway(data.giveawayId),
    ),
  );

export const deleteEndedGiveaway = createServerFn({ method: "POST" })
  .validator((data) =>
    z
      .object({ giveawayId: z.string().min(1).max(80) })
      .strict()
      .parse(data),
  )
  .handler(({ data }) =>
    import("./giveaways.server").then(({ deleteEndedGiveaway }) =>
      deleteEndedGiveaway(data.giveawayId),
    ),
  );
