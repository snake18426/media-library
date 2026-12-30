<!-- 影片卡片：图片（竖版海报 / 横版背景）+ 图上年份与演员标签 + 下方番号与标题。 -->
<template>
    <article class="movie-card" :class="{ 'is-selecting': selectable, 'is-selected': selected }" @click="onClick">
        <div class="poster-frame" :class="`is-${layout}`">
            <!-- 没图就不发请求：以前无条件渲染 img，缺图的卡片满屏都是破图图标 -->
            <img v-if="showImage" :src="imageSrc" :alt="item.title || item.code" loading="lazy" @error="broken = true" />
            <span v-else class="poster-empty">{{ placeholderText(layout) }}</span>
            <span v-if="releaseYear" class="poster-tag is-year">{{ releaseYear }}</span>
            <span v-if="actorText" class="poster-tag is-actors" :title="actorText">{{ actorText }}</span>

            <!-- 批量选择模式：右上角勾选，点卡片即切换选中 -->
            <span v-if="selectable" class="select-mark" :class="{ 'is-on': selected }">
                <CheckIcon v-if="selected" />
            </span>

            <!-- 收藏：已收藏常显，未收藏只在悬停时出现，免得每张卡都在抢注意力 -->
            <button
                v-if="!selectable"
                type="button"
                class="card-fav"
                :class="{ 'is-on': favorite }"
                :title="favorite ? '取消收藏' : '收藏'"
                @click.stop="onToggleFavorite"
            >
                <HeartFilledIcon v-if="favorite" />
                <HeartIcon v-else />
            </button>

        </div>

        <div class="card-body">
            <p class="card-line">
                <!-- 没番号就不占位：留一条「—」比不显示更像出错 -->
                <span v-if="item.code" class="card-code code-text">{{ item.code }}</span>
                <span class="card-title">{{ item.title || item.fileName || '未命名影片' }}</span>
            </p>
        </div>
    </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CheckIcon, HeartFilledIcon, HeartIcon } from 'tdesign-icons-vue-next'

const props = withDefaults(defineProps<{ item: MovieListItem; layout?: 'poster' | 'fanart'; selectable?: boolean; selected?: boolean }>(), {
    layout: 'poster',
    selectable: false,
    selected: false
})
const emit = defineEmits<{ open: [item: MovieListItem]; toggle: [item: MovieListItem] }>()

/** 选择模式下点卡片是勾选，否则打开详情 */
const onClick = (): void => {
    if (props.selectable) emit('toggle', props.item)
    else emit('open', props.item)
}

/** 按版式取图：横版要背景图，竖版要封面，缺哪张都不拿另一张凑 */
const imageSrc = computed(() => (props.layout === 'fanart' ? props.item.fanartSrc : props.item.posterSrc))

/**
 * 图片加载失败过就显示文字占位。
 * src 为空（页面没拼地址）或加载失败（图被删过、路径变了）都落到这里，
 * 提示文字按版式给：「无背景图」/「无封面图」。
 */
const broken = ref(false)
watch(imageSrc, () => {
    broken.value = false
})
const showImage = computed(() => Boolean(imageSrc.value) && !broken.value)

/** 发行日期只取年份，卡片空间有限，完整日期放到详情页 */
const releaseYear = computed(() => {
    const match = /^(\d{4})/.exec(props.item.releaseDate || '')
    return match ? match[1] : ''
})

/** 演员一行展示，多了用顿号连接后由 CSS 省略 */
const actorText = computed(() => (props.item.actors?.length ? props.item.actors.join('、') : ''))

/*
 * 收藏状态用本地 ref：useFetch / useState 的 data 是 shallowRef，
 * 直接改 item.favorite 不会触发重渲染，所以卡片自己存一份并与 prop 同步。
 */
const favorite = ref(Boolean(props.item.favorite))
watch(
    () => props.item.favorite,
    (value) => {
        favorite.value = Boolean(value)
    }
)

/** 点心的动作交给全局收藏弹窗：让用户选片单，没片单就进「默认收藏夹」 */
const { open: openFavoriteDialog } = useFavoriteDialog()

const onToggleFavorite = (): void => {
    openFavoriteDialog(props.item)
}

// 弹窗里改动收藏后，卡片重新读一次字段（data 是 shallowRef，不会自动触发）
const favoriteTick = useFavoriteTick()
watch(favoriteTick, () => {
    favorite.value = Boolean(props.item.favorite)
})
</script>

<style scoped>
.movie-card {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    border: 1px solid transparent;
    border-radius: var(--app-radius-lg);
    background: var(--app-surface-raised);
    cursor: pointer;
    transition:
        transform 200ms ease,
        border-color 200ms ease,
        box-shadow 200ms ease;
}

.movie-card:hover {
    transform: translateY(-3px);
    border-color: var(--app-gold-line);
    box-shadow: var(--app-shadow-md);
}

.poster-frame {
    position: relative;
    overflow: hidden;
    background: #dfe3df;
}

/* 批量选择：选中卡片描边 + 勾选角标 */
.movie-card.is-selected {
    border-color: var(--app-gold);
    box-shadow: 0 0 0 1px rgb(183 121 31 / 32%);
}

.select-mark {
    position: absolute;
    top: 8px;
    right: 8px;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border: 1.5px solid rgb(255 255 255 / 80%);
    border-radius: 50%;
    background: rgb(20 26 29 / 45%);
    color: #241505;
    backdrop-filter: blur(4px);
    transition:
        background 140ms ease,
        border-color 140ms ease;
}

.select-mark.is-on {
    border-color: var(--app-gold);
    background: var(--app-gold);
}

.select-mark svg {
    font-size: 14px;
}

/* 竖版用海报比例，横版跟着背景图变成 16:9 */
.poster-frame.is-poster {
    aspect-ratio: 3 / 4;
}

.poster-frame.is-fanart {
    aspect-ratio: 16 / 9;
}

.poster-frame::after {
    position: absolute;
    inset: 52% 0 0;
    background: linear-gradient(180deg, transparent, rgb(8 12 14 / 70%));
    content: '';
    pointer-events: none;
}

.poster-frame.is-fanart::after {
    inset: 58% 0 0;
}

.poster-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    /* 文字占位比破图安静：低对比、不抢视线，也不假装有图 */
    /* 斜纹用现成的两级表面色，暗色主题下自动跟着走，不用另造 token */
    background: repeating-linear-gradient(135deg, var(--app-surface-soft) 0 9px, var(--app-surface) 9px 18px);
    /* faint 在斜纹上几乎看不清，用 muted 保证「无封面图」这几个字真的能读出来 */
    color: var(--app-muted);
    font-size: 12.5px;
    letter-spacing: 0.06em;
    user-select: none;
}

.poster-frame img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 500ms cubic-bezier(0.2, 0.7, 0.2, 1);
}

.movie-card:hover .poster-frame img {
    transform: scale(1.035);
}

.poster-badge {
    position: absolute;
    z-index: 2;
    top: 9px;
    right: 9px;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--app-gold);
    color: #241505;
    font-size: 11px;
    font-weight: 600;
}

/* 年份 / 演员：半透明胶囊标签，压在图上也能读清 */
.poster-tag {
    position: absolute;
    z-index: 2;
    max-width: calc(100% - 18px);
    padding: 2px 7px;
    overflow: hidden;
    border-radius: 999px;
    background: rgb(8 12 14 / 58%);
    color: #fff;
    font-size: 11px;
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
    backdrop-filter: blur(6px);
}

.poster-tag.is-year {
    top: 9px;
    left: 9px;
    color: #eee;
    font-family: var(--font-mono);
    letter-spacing: 0.02em;
}

.poster-tag.is-actors {
    bottom: 9px;
    left: 9px;
    color: rgb(255 255 255 / 88%);
}

/* 播放入口：默认隐藏，悬停或键盘聚焦时浮现 */



/* 收藏按钮：右下角。未收藏时悬停才出现（键盘聚焦也出现），已收藏常显 */
.card-fav {
    position: absolute;
    z-index: 4;
    right: 8px;
    bottom: 8px;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid rgb(255 255 255 / 26%);
    border-radius: 50%;
    background: rgb(8 12 14 / 52%);
    color: rgb(255 255 255 / 86%);
    font-size: 15px;
    opacity: 0;
    cursor: pointer;
    backdrop-filter: blur(6px);
    transition:
        opacity 160ms ease,
        background 160ms ease,
        color 160ms ease,
        border-color 160ms ease;
}

.movie-card:hover .card-fav,
.card-fav:focus-visible,
.card-fav.is-on {
    opacity: 1;
}

.card-fav:hover {
    border-color: #e36b7f;
    background: rgb(227 107 127 / 88%);
    color: #fff;
}

.card-fav.is-on {
    border-color: rgb(227 107 127 / 64%);
    color: #f2627a;
}

.card-fav.is-on:hover {
    color: #fff;
}

.card-body {
    padding: 9px 6px 6px;
    border-top: 1px solid var(--app-line);
}

/* 番号与标题连排：番号用金色等宽字，整体最多两行，超出省略 */
.card-line {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;
    color: var(--app-ink);
    font-size: 12px;
    font-weight: 600;
    line-height: 1.5;
    word-break: break-word;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    /* 固定预留两行：短标题也占满，翻页时卡片高度不跳 */
    min-height: calc(1.5em * 2);
}

.card-code {
    margin-right: 6px;
    color: var(--app-gold);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.02em;
}

.card-title {
    font-weight: 600;
}
</style>
