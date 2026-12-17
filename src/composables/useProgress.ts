import { useStorage } from '@vueuse/core';
import { ref } from 'vue';
import { isInWatchlist, setWatched } from './useWatchlist';

export interface ProgressEntry {
  watched: number;
  duration: number;
  lastUpdated: number;
  type: 'movie' | 'tv';
  season?: number;
  episode?: number;
  completed?: boolean;
}

interface ProgressMap {
  [key: string]: ProgressEntry;
}

export const watchProgress = useStorage<ProgressMap>('watchProgress', {});

export const isTracking = ref(false);

interface PlayerReport {
  watched: number;
  duration: number;
  ended?: boolean;
  season?: number;
  episode?: number;
}

export interface Playback extends PlayerReport {
  /** Set when the player moved to another episode by itself. */
  switchedTo?: { season: number; episode: number; isPlaying: boolean };
}

/** Live position of the main player, null until it reports one. */
export const playback = ref<Playback | null>(null);

const TRACKED_ORIGINS: Record<string, string> = {
  'vidlink.pro': 'vidlink',
  'www.vidy.st': 'vidy',
  'cinesrc.st': 'cinesrc',
  'embed.vidrift.net': 'vidrift',
  'player.videasy.net': 'videasy',
  'player.videasy.to': 'videasy',
  'vidfast.pro': 'vidfast',
  'vidfast.vc': 'vidfast',
  'cinemaos.tech': 'cinemaos',
  'player.vidlove.cc': 'vidlove',
  'vidcore.io': 'vidcore',
  'vsembed.ru': 'vidsrc',
  'anyembed.xyz': 'anyembed'
};

// These players ignore start-time URL params and only seek when the parent asks.
const RESUME_MESSAGES: Record<string, (seconds: number) => unknown> = {
  vidlove: seconds => ({ type: 'seek', time: seconds }),
  vidrift: seconds => ({ type: 'vidrift:resume', currentTime: seconds })
};

function parseMessage(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === 'object' && raw !== null) return raw as Record<string, unknown>;
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  return null;
}

function readEpisode(data: Record<string, unknown>): Pick<PlayerReport, 'season' | 'episode'> {
  const season = Number(data.season);
  const episode = Number(data.episode);
  return season && episode ? { season, episode } : {};
}

function normalizeProgress(
  origin: string,
  data: Record<string, unknown>
): PlayerReport | null {
  const source = TRACKED_ORIGINS[origin];
  if (!source) return null;

  switch (source) {
    case 'vidy':
    case 'vidlink':
    case 'vidfast':
    case 'vidlove':
    case 'vidcore':
    case 'cinemaos':
    case 'anyembed': {
      const d = data.data as Record<string, unknown> | undefined;
      if (data.type !== 'PLAYER_EVENT' || !d) break;
      if (d.event !== 'timeupdate' && d.event !== 'ended') break;

      const watched = d.timestamp ?? d.currentTime;
      if (watched === undefined || d.duration === undefined) break;
      return {
        watched: Number(watched),
        duration: Number(d.duration),
        ended: d.event === 'ended',
        ...readEpisode(d)
      };
    }

    case 'vidrift': {
      // Sent several seconds before the new episode reports its position.
      if (data.type === 'vidrift:episode') return { watched: 0, duration: 0, ...readEpisode(data) };
      if (data.type === 'vidrift:progress' && data.currentTime !== undefined && data.duration !== undefined) {
        return {
          watched: data.currentTime as number,
          duration: data.duration as number,
          ...readEpisode(data)
        };
      }
      break;
    }

    case 'cinesrc': {
      if (data.type === 'cinesrc:timeupdate' && data.currentTime !== undefined && data.duration !== undefined) {
        return { watched: data.currentTime as number, duration: data.duration as number };
      }
      break;
    }

    case 'videasy': {
      if (data.type === 'MEDIA_DATA') {
        const d = data.data as Record<string, unknown> | undefined;
        if (d) {
          const progress = d.progress as Record<string, number> | undefined;
          if (progress && progress.watched !== undefined && progress.duration !== undefined) {
            return { watched: progress.watched, duration: progress.duration };
          }
        }
      }
      break;
    }

    case 'vidsrc': {
      if (data.event === 'time') {
        const time = data.data as number | undefined;
        const duration = data.duration as number | undefined;
        if (time !== undefined && duration !== undefined && duration > 0) {
          return { watched: time, duration };
        }
      }
      break;
    }
  }

  return null;
}

/** Some servers report from a frame nested inside the one we embed. */
function isFromFrame(source: MessageEventSource | null, frame: Window | null): boolean {
  let current = source as Window | null;
  while (current && frame) {
    if (current === frame) return true;
    if (current === current.parent) return false;
    current = current.parent;
  }
  return false;
}

function buildKey(
  mediaId: string | number,
  type: 'movie' | 'tv',
  season?: number,
  episode?: number
): string {
  if (type === 'tv' && season && episode) {
    return `${mediaId}:tv:s${season}e${episode}`;
  }
  return `${mediaId}:${type}`;
}

export function saveProgress(
  mediaId: string | number,
  type: 'movie' | 'tv',
  watched: number,
  duration: number,
  season?: number,
  episode?: number
): void {
  if (duration <= 0 || watched < 0) return;

  const key = buildKey(mediaId, type, season, episode);
  const completed = (watched / duration) * 100 >= 95;

  if (completed && isInWatchlist(mediaId, type)) {
    setWatched(mediaId, type, true);
  }

  watchProgress.value[key] = {
    watched,
    duration,
    lastUpdated: Date.now(),
    type,
    season,
    episode,
    completed
  };
}

export function getProgress(
  mediaId: string | number,
  type: 'movie' | 'tv',
  season?: number,
  episode?: number
): ProgressEntry | null {
  const key = buildKey(mediaId, type, season, episode);
  return watchProgress.value[key] || null;
}

export function getProgressPercent(
  mediaId: string | number,
  type: 'movie' | 'tv',
  season?: number,
  episode?: number
): number {
  const entry = getProgress(mediaId, type, season, episode);
  if (!entry || entry.duration <= 0) return 0;
  return Math.min(Math.round((entry.watched / entry.duration) * 100), 100);
}

export function getResumeTimestamp(
  mediaId: string | number,
  type: 'movie' | 'tv',
  season?: number,
  episode?: number
): number {
  const entry = getProgress(mediaId, type, season, episode);
  if (!entry || entry.duration <= 0) return 0;
  const percent = (entry.watched / entry.duration) * 100;
  if (percent >= 95) return 0;
  return Math.floor(entry.watched);
}

export function getAllProgress(): ProgressMap {
  return watchProgress.value;
}

export type TitleProgress = ProgressEntry & { mediaId: string };

export function listProgress(): TitleProgress[] {
  return Object.entries(watchProgress.value).map(([key, entry]) => ({
    ...entry,
    mediaId: key.split(':')[0]
  }));
}

export function startProgressTracking(
  getFrame: () => Window | null,
  mediaId: string | number,
  type: 'movie' | 'tv',
  season?: number,
  episode?: number
): () => void {
  isTracking.value = true;
  playback.value = null;

  let startedEpisode = false;
  const resumeAt = getResumeTimestamp(mediaId, type, season, episode);
  let resumePending = resumeAt > 0;

  const handler = (event: MessageEvent) => {
    const origin = event.origin?.replace(/^https?:\/\//, '') || '';
    if (!TRACKED_ORIGINS[origin] || !isFromFrame(event.source, getFrame())) return;

    const data = parseMessage(event.data);
    if (!data) return;

    const progress = normalizeProgress(origin, data);
    if (!progress) return;

    // Seek on the first progress report, when the player is known to be listening,
    // and skip saving that pre-seek position so it doesn't overwrite the resume point.
    const resumeMessage = RESUME_MESSAGES[TRACKED_ORIGINS[origin]];
    if (resumePending && resumeMessage) {
      resumePending = false;
      (event.source as Window | null)?.postMessage(resumeMessage(resumeAt), event.origin);
      return;
    }

    const isOtherEpisode = type === 'tv' && progress.season !== undefined &&
      (progress.season !== season || progress.episode !== episode);

    if (isOtherEpisode) {
      // Only a move away from the requested episode counts as a switch.
      if (startedEpisode && !playback.value?.switchedTo) {
        playback.value = {
          watched: 0,
          duration: 0,
          switchedTo: {
            season: progress.season!,
            episode: progress.episode!,
            // Some players rename the episode but stay stuck at the end of the old video.
            isPlaying: progress.watched <= progress.duration / 2
          }
        };
      }
      return;
    }

    startedEpisode = true;
    playback.value = progress;
    saveProgress(mediaId, type, progress.watched, progress.duration, season, episode);
  };

  window.addEventListener('message', handler);

  return () => {
    window.removeEventListener('message', handler);
    isTracking.value = false;
    playback.value = null;
  };
}

export function useProgress() {
  return {
    watchProgress,
    isTracking,
    saveProgress,
    getProgress,
    getProgressPercent,
    getResumeTimestamp,
    getAllProgress,
    startProgressTracking
  };
}
