export type GiveawayWinner = {
  name: string;
  avatarUrl: string | null;
};

export type GiveawayCard = {
  id: string;
  reward: string;
  status: "active" | "ended";
  endsAt: string;
  createdAt: string;
  endedAt: string | null;
  participantCount: number;
  joined: boolean;
  winner: GiveawayWinner | null;
};

export type GiveawayBoard = {
  giveaway: GiveawayCard | null;
  canManage: boolean;
  serverNow: number;
};
