<template>
    <Transition name="next-episode">
        <dialog
            v-if="isPrompting"
            ref="cardEl"
            class="next-episode"
            aria-label="Next episode"
            tabindex="-1"
            autofocus
            @cancel.prevent
        >
            <img
                v-if="episode.still_path"
                class="next-episode__still"
                :src="useWebImage(episode.still_path, 'medium')"
                alt=""
            />
            <div class="next-episode__body">
                <p class="meta next-episode__eyebrow">
                    Up next · S{{ episode.season_number }} · E{{ String(episode.episode_number).padStart(2, '0') }}
                </p>
                <h3 class="next-episode__title">{{ episode.name || `Episode ${episode.episode_number}` }}</h3>
                <p v-if="autoplayNextEpisode && !isFinished" class="meta next-episode__countdown">
                    Playing in {{ secondsLeft }}s
                </p>
                <div class="next-episode__actions">
                    <LmButton size="sm" @click="emit('play')">Play now</LmButton>
                    <LmButton size="sm" variant="ghost" @click="dismiss">Dismiss</LmButton>
                </div>
            </div>
        </dialog>
    </Transition>
</template>

<script lang="ts">
import { defineComponent, PropType, ref, watch } from 'vue';
import { LmButton } from '../primitives';
import { useNextEpisode } from '../../composables/useNextEpisode';
import { Episode } from '../../composables/useTvShows';
import { useWebImage } from '../../utils/useWebImage';

export default defineComponent({
    name: 'NextEpisodeCard',
    components: { LmButton },
    props: {
        episode: { type: Object as PropType<Episode>, required: true },
        /** True while the player's own fullscreen hides the rest of the page. */
        isCovered: { type: Boolean, default: false }
    },
    emits: ['play'],
    setup(props, { emit }) {
        const cardEl = ref<HTMLDialogElement | null>(null);
        const { autoplayNextEpisode, secondsLeft, isFinished, isPrompting, dismiss } = useNextEpisode();

        watch(isFinished, (finished) => {
            if (finished && isPrompting.value && autoplayNextEpisode.value) emit('play');
        });

        // Only a modal dialog can sit above a fullscreen iframe and still be clicked.
        watch([cardEl, () => props.isCovered], ([card, isCovered]) => {
            if (!card) return;
            card.close();
            if (isCovered) card.showModal();
            else card.open = true;
        }, { flush: 'post' });

        return {
            cardEl,
            autoplayNextEpisode,
            secondsLeft,
            isFinished,
            isPrompting,
            dismiss,
            emit,
            useWebImage
        };
    }
});
</script>

<style lang="scss" scoped>
.next-episode {
    position: absolute;
    inset: auto var(--s-4) 5.5rem auto;
    z-index: 2;
    display: flex;
    gap: var(--s-4);
    width: min(400px, calc(100% - 2 * var(--s-4)));
    margin: 0;
    padding: var(--s-3);
    border: 0;
    background: var(--ink-800);
    color: var(--bone-50);
    border-radius: var(--r-md);
    box-shadow: inset 0 0 0 1px var(--rule-strong), var(--shadow-lg);

    &:modal { position: fixed; }
    &::backdrop { background: none; }
    &:focus { outline: none; }

    &__still {
        width: 128px;
        aspect-ratio: 16 / 9;
        align-self: center;
        object-fit: cover;
        border-radius: var(--r-sm);
        flex-shrink: 0;
    }

    &__body {
        display: grid;
        gap: var(--s-1);
        min-width: 0;
        flex: 1;
    }

    &__eyebrow,
    &__countdown {
        margin: 0;
        color: var(--bone-300);
    }

    &__countdown { font-variant-numeric: tabular-nums; }

    &__title {
        margin: 0;
        font-family: var(--font-display);
        font-weight: 500;
        font-size: var(--fs-base);
        line-height: var(--lh-snug);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    &__actions {
        display: flex;
        gap: var(--s-2);
        margin-top: var(--s-1);
    }

    @media (max-width: 640px) {
        right: var(--s-2);
        bottom: 3.5rem;
        width: auto;
        max-width: calc(100% - 2 * var(--s-2));

        &__still { display: none; }
    }
}

.next-episode-enter-active,
.next-episode-leave-active {
    transition:
        opacity var(--dur-fast) var(--ease-out),
        transform var(--dur-fast) var(--ease-out);
}

.next-episode-enter-from,
.next-episode-leave-to {
    opacity: 0;
    transform: translateY(8px);
}

@media (prefers-reduced-motion: reduce) {
    .next-episode-enter-from,
    .next-episode-leave-to {
        transform: none;
    }
}
</style>
