import { useStorage } from '@vueuse/core';
import { computed, ref } from 'vue';
import { playback } from './useProgress';

export const autoplayNextEpisode = useStorage<boolean>('lm:upnext:autoplay', false);

const PROMPT_SECONDS = 60;
/** Anything shorter is a pre-roll ad, not an episode. */
const MIN_EPISODE_SECONDS = 120;

export function useNextEpisode() {
  const dismissed = ref(false);

  const isEpisode = computed(() => (playback.value?.duration || 0) >= MIN_EPISODE_SECONDS);

  const secondsLeft = computed(() => {
    if (!playback.value) return 0;
    return Math.max(0, Math.ceil(playback.value.duration - playback.value.watched));
  });

  // Not every server sends an "ended" event, so the last second counts too.
  const isFinished = computed(() =>
    isEpisode.value && (!!playback.value?.ended || secondsLeft.value <= 1)
  );

  const isPrompting = computed(() =>
    isEpisode.value && !dismissed.value && (isFinished.value || secondsLeft.value <= PROMPT_SECONDS)
  );

  const dismiss = () => {
    dismissed.value = true;
  };

  return { autoplayNextEpisode, secondsLeft, isFinished, isPrompting, dismiss };
}
