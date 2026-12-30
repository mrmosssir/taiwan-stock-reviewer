import { CLOUD_WORKER_BASE, workerFetch } from '../utils/authClient';

export interface CloudWatchlistFolder {
  id: string;
  name: string;
  stocks: string[];
}

export const fetchUserWatchlist = async (): Promise<{
  hasSavedData: boolean;
  folders: CloudWatchlistFolder[];
  activeFolderId: string;
} | null> => {
  try {
    const res = await workerFetch(`${CLOUD_WORKER_BASE}/api/user/watchlist`);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success) return null;
    return {
      hasSavedData: Boolean(data.hasSavedData),
      folders: Array.isArray(data.folders) ? data.folders : [],
      activeFolderId: String(data.activeFolderId || 'default'),
    };
  } catch (err) {
    console.error('Error fetching cloud watchlist:', err);
    return null;
  }
};

export const saveUserWatchlist = async (
  folders: CloudWatchlistFolder[],
  activeFolderId: string
): Promise<boolean> => {
  try {
    const res = await workerFetch(`${CLOUD_WORKER_BASE}/api/user/watchlist`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folders, activeFolderId }),
    });
    return res.ok;
  } catch (err) {
    console.error('Error saving cloud watchlist:', err);
    return false;
  }
};
