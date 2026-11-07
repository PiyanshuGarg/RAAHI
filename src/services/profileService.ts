import { api, delay } from "@/lib/api";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import type { User } from "@/types";

export interface ProfileService {
  update(patch: Partial<User>): Promise<void>;
}

const mock: ProfileService = {
  async update(patch) { await delay(400); useDemo.getState().updateUser(patch); },
};
const http: ProfileService = {
  update: (patch) => api("/users/me", { method: "PATCH", json: patch }),
};

export const profileService: ProfileService = config.useMock ? mock : http;
