const API_URL = (import.meta.env.VITE_BACKEND_URL || "http://127.0.0.1:8080").replace(/\/+$/, "");

async function requestJson(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.error || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}

export const api = {
  ensureUser: (uuid, general_info) =>
    requestJson("/add-user", {
      method: "POST",
      body: JSON.stringify({ uuid, general_info }),
    }),

  updateUserProfile: (uuid, { name, username }) =>
    requestJson("/update-user-profile", {
      method: "POST",
      body: JSON.stringify({ uuid, name, username }),
    }),

  getUserProfile: (uuid) =>
    requestJson(`/get-user-profile?uuid=${encodeURIComponent(uuid)}`),

  getPlateHistory: (uuid) =>
    requestJson(`/get-full-plate-history?uuid=${encodeURIComponent(uuid)}`),

  addPlate: (uuid, plate_info) =>
    requestJson("/plate-found", {
      method: "POST",
      body: JSON.stringify({ uuid, plate_info }),
    }),

  updatePlate: (uuid, plate_info) =>
    requestJson("/update-plate", {
      method: "POST",
      body: JSON.stringify({ uuid, plate_info }),
    }),

  uploadPlatePhoto: async (uuid, plateNum, file) => {
    const formData = new FormData();
    formData.append("uuid", uuid);
    if (plateNum) {
      formData.append("plate_num", String(plateNum));
    }
    formData.append("file", file);

    const res = await fetch(`${API_URL}/upload-plate-photo`, {
      method: "POST",
      body: formData,
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const message = data?.error || `Photo upload failed (${res.status})`;
      throw new Error(message);
    }
    return data;
  },

  deleteLastPlate: (uuid) =>
    requestJson("/delete-last-plate", {
      method: "POST",
      body: JSON.stringify({ uuid }),
    }),

  getUserLeagues: (uuid) =>
    requestJson(`/get-user-leagues?uuid=${encodeURIComponent(uuid)}`),

  getLeagueInfo: (leagueId) =>
    requestJson(`/get-league-info?league_id=${encodeURIComponent(leagueId)}`),

  createLeague: (uuid, league_name) =>
    requestJson("/create-league", {
      method: "POST",
      body: JSON.stringify({ uuid, league_name }),
    }),

  joinLeague: (uuid, league_id) =>
    requestJson("/join-league", {
      method: "POST",
      body: JSON.stringify({ uuid, league_id }),
    }),

  leaveLeague: (uuid, league_id) =>
    requestJson("/leave-league", {
      method: "POST",
      body: JSON.stringify({ uuid, league_id }),
    }),

  updateLeague: (uuid, league_id, league_name) =>
    requestJson("/update-league", {
      method: "POST",
      body: JSON.stringify({ uuid, league_id, league_name }),
    }),

  removeLeagueMember: (uuid, league_id, target_uuid) =>
    requestJson("/remove-league-member", {
      method: "POST",
      body: JSON.stringify({ uuid, league_id, target_uuid }),
    }),

  deleteLeague: (uuid, league_id) =>
    requestJson("/delete-league", {
      method: "POST",
      body: JSON.stringify({ uuid, league_id }),
    }),

  setFavouriteLeague: (uuid, league_id) =>
    requestJson("/set-favourite-league", {
      method: "POST",
      body: JSON.stringify({ uuid, league_id }),
    }),
};
