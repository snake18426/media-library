<!-- 系统设置页：整理参数、数据源地址、媒体库目录、过滤规则与任务记录。 -->
<template>
    <div class="page-shell">
        <header class="page-header">
            <div>
                <h1 class="page-title">{{ currentSection.label }}</h1>
                <p class="page-subtitle">{{ sectionSubtitle }}</p>
            </div>
            <div class="settings-actions">
                <TButton theme="primary" :loading="saving" @click="save">
                    <template #icon>
                        <CheckIcon />
                    </template>
                    保存设置
                </TButton>
            </div>
        </header>

        <div class="settings-layout" :class="{ 'is-single': !isScrapeTab }">
            <!-- 媒体库 / 播放 / 外观已经在控制台侧栏里，页内导航只服务刮削这一组 -->
            <aside v-if="isScrapeTab" class="settings-nav">
                <!-- 刮削就这一组，压平成单层列表，别再来一层组标题 -->
                <div class="nav-group">
                    <button v-for="section in sections" :key="section.key" type="button" class="nav-entry"
                            :class="{ 'is-active': currentTab === section.key }"
                            :title="section.hint" @click="goTab(section.key)"
                    >
                        <span class="nav-entry-label">{{ section.label }}</span>
                    </button>
                </div>
                <div class="nav-foot">配置与索引存于 <code>data/library.db</code>，可用 <code>NUXT_DATA_DIR</code> 覆盖。</div>
            </aside>

            <section class="surface-panel settings-content">
                <template v-if="currentTab === 'scrape'">
                    <div class="form-block">
                        <h3>扫描范围</h3>
                        <TForm :label-width="140" class="settings-form">
                            <div class="form-grid">
                                <TFormItem label="跳过已整理视频">
                                    <TSwitch v-model="settings.scrapeSettings.skipVideosWithNfo" />
                                    <span class="field-hint">已带元数据的视频不再重复扫描</span>
                                </TFormItem>
                                <TFormItem label="包含图片不全的视频">
                                    <TSwitch v-model="settings.scrapeSettings.includeIncompleteImages" />
                                    <span class="field-hint">缺封面或背景的视频也纳入列表</span>
                                </TFormItem>
                                <TFormItem label="最小文件大小">
                                    <TInputNumber v-model="settings.scrapeSettings.minVideoSizeMB" :min="0" class="number-input">
                                        <template #suffix>MB</template>
                                    </TInputNumber>
                                    <span class="field-hint">低于该值的文件视为广告或碎片</span>
                                </TFormItem>
                            </div>
                        </TForm>
                    </div>

                    <div class="form-block">
                        <h3>过滤规则</h3>
                        <div class="rule-grid">
                            <article class="rule-card">
                                <header class="rule-head">
                                    <div>
                                        <h3>排除的类别</h3>
                                        <p>命中这些类别的影片会被跳过；支持 <code>*</code> 通配。</p>
                                    </div>
                                    <span class="rule-count">{{ lineCount(genreText) }} 条</span>
                                </header>
                                <TTextarea
                                    v-model="genreText"
                                    class="rule-input"
                                    :spellcheck="false"
                                    placeholder="VR&#10;4K&#10;素人*"
                                />
                            </article>

                            <article class="rule-card">
                                <header class="rule-head">
                                    <div>
                                        <h3>无码番号规则</h3>
                                        <p>文件名或番号命中即判为无码，进「无码」库。</p>
                                    </div>
                                    <span class="rule-count">{{ lineCount(codeText) }} 条</span>
                                </header>
                                <TTextarea
                                    v-model="codeText"
                                    class="rule-input"
                                    :spellcheck="false"
                                    placeholder="FC2-PPV-*&#10;HEYZO-*"
                                />
                            </article>

                            <article class="rule-card">
                                <header class="rule-head">
                                    <div>
                                        <h3>文件名替换</h3>
                                        <p>刮削前按顺序把文件名里的噪声串删掉。</p>
                                    </div>
                                    <span class="rule-count">{{ lineCount(replaceText) }} 条</span>
                                </header>
                                <TTextarea
                                    v-model="replaceText"
                                    class="rule-input"
                                    :spellcheck="false"
                                    placeholder="[Thz.la]&#10;hhd800.com"
                                />
                            </article>
                        </div>
                    </div>
                </template>

                <template v-else-if="currentTab === 'sources'">
                    <div class="source-grid">
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">AVMOO</span>
                                <span class="source-hint">有码较全，抓取速度快</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.AVMOO" placeholder="https://example.com" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">AVSOX</span>
                                <span class="source-hint">无码较全，抓取速度快</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.AVSOX" placeholder="https://example.com" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">JAVDB</span>
                                <span class="source-hint">资料详细，支持多语言标题</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.JAVDB" placeholder="https://example.com" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">JAVBUS</span>
                                <span class="source-hint">影片覆盖广，速度快</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.JAVBUS" placeholder="https://example.com" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">JAVLIBRARY</span>
                                <span class="source-hint">有码最全，缺少系列</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.JAVLIBRARY" placeholder="https://example.com" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">JAVRATE</span>
                                <span class="source-hint">资料详细，译名较多</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.JAVRATE" placeholder="https://example.com" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">GGJAV</span>
                                <span class="source-hint">含简介、女优头像与预览图</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.GGJAV" placeholder="https://ggjav.com" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">7MMTV</span>
                                <span class="source-hint">结构化资料，含演员/导演/厂商</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings['7MMTV']" placeholder="https://7mmtv.sx/zh" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">AIRAVMN</span>
                                <span class="source-hint">含剧情简介、演员与标签</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.AIRAVMN" placeholder="https://airavmn.com" />
                        </div>
                        <div class="source-card">
                            <div class="source-head">
                                <span class="source-name code-text">JAVMENU</span>
                                <span class="source-hint">含时长、导演、类别、演员与预览图（不取发行日）</span>
                            </div>
                            <TInput v-model="settings.scrapeSettings.JAVMENU" placeholder="https://javmenu.com/zh" />
                        </div>
                    </div>

                </template>

                <template v-else-if="currentTab === 'collect'">
                    <div class="form-block">
                        <h3>请求标识</h3>
                        <TForm :label-width="140" class="settings-form">
                            <TFormItem label="浏览器标识">
                                <TInput v-model="settings.scrapeSettings.userAgent" placeholder="Mozilla/5.0 ..." />
                                <span class="field-hint">抓取数据源时带的 User-Agent；站点拒绝访问时可以先换这个</span>
                            </TFormItem>
                            <TFormItem label="JavRate Cookie">
                                <TTextarea v-model="settings.scrapeSettings.javrateCookie" :autosize="{ minRows: 2, maxRows: 5 }" placeholder="cf_clearance=...; 其它 Cookie 用分号隔开" />
                                <span class="field-hint">
                                    JavRate 在 Cloudflare 后面，机房 / Docker 部署常被要求过验证，表现为「返回 Cloudflare 验证页」。把你自己浏览器里访问 javrate.com 时的 Cookie 整段贴进来即可（开发者工具 → Application → Cookies）。只在 JavRate 的请求里发送；有效期通常几天到几周，过期后补全又失败时回来更新。
                                </span>
                            </TFormItem>
                            <TFormItem label="JAVDB Cookie">
                                <TTextarea v-model="settings.scrapeSettings.javdbCookie" :autosize="{ minRows: 2, maxRows: 5 }" placeholder="_jdb_session=...; 其它 Cookie 用分号隔开" />
                                <span class="field-hint">
                                    JAVDB 搜索公开，详情页在部分网络环境下要求登录。可直接粘贴浏览器登录 javdb.com 后的整段 Cookie，或用下方账号密码登录自动填入；只在 JAVDB 的请求里发送。
                                </span>
                            </TFormItem>
                            <TFormItem label="JAVDB 账号登录">
                                <div class="javdb-login-row">
                                    <TInput v-model="javdbAccount" placeholder="邮箱或用户名" style="flex: 1; min-width: 140px" />
                                    <TInput v-model="javdbPassword" type="password" placeholder="密码" style="flex: 1; min-width: 140px" />
                                    <TButton variant="outline" :loading="javdbLogging" :disabled="!javdbAccount.trim() || !javdbPassword" @click="openJavdbLogin">登录</TButton>
                                </div>
                                <span class="field-hint">
                                    JAVDB 登录需要图形验证码：点「登录」后输入验证码，成功后会自动填入上方 Cookie，再点右上角「保存设置」。账号密码只用于本次登录，不会落盘。
                                </span>
                            </TFormItem>
                            <TFormItem label="JAVBUS Cookie">
                                <TTextarea v-model="settings.scrapeSettings.javbusCookie" :autosize="{ minRows: 2, maxRows: 4 }" placeholder="existmag=all; 其它 Cookie 用分号隔开" />
                                <span class="field-hint">JAVBUS 公开页面一般不需要登录；被 Cloudflare / 年龄验证拦截时，把浏览器访问 javbus.com 的整段 Cookie 贴进来。默认请求已带 existmag=all。</span>
                            </TFormItem>
                            <TFormItem label="JAVLIBRARY Cookie">
                                <TTextarea v-model="settings.scrapeSettings.javlibraryCookie" :autosize="{ minRows: 2, maxRows: 4 }" placeholder="cf_clearance=...; 其它 Cookie 用分号隔开" />
                                <span class="field-hint">JAVLIBRARY 在 Cloudflare 后面，机房 / Docker 部署常被拦成「Just a moment」；把浏览器访问 javlibrary.com 后的整段 Cookie 贴进来，Cookie 只发给 JAVLIBRARY。</span>
                            </TFormItem>
                        </TForm>
                    </div>
                </template>

                <template v-else-if="currentTab === 'multi'">
                    <div class="section-head">
                        <h2>多源抓取顺序</h2>
                        <p>越靠前越优先；某个源缺字段时会自动落到下一个。仅在「多源」模式下生效，有码 / 无码各自独立。</p>
                    </div>
                    <div class="priority-grid">
                        <div v-for="group in priorityGroups" :key="group.kind" class="priority-card">
                            <div class="library-field-head">
                                <span class="library-dot" :class="group.kind === 'censored' ? 'is-censored' : 'is-uncensored'" />
                                <h3>{{ group.label }}</h3>
                            </div>
                            <ul class="priority-list">
                                <li v-for="(name, index) in settings.scrapeSettings.sourcePriority[group.kind]" :key="name" class="priority-item">
                                    <span class="priority-index">{{ index + 1 }}</span>
                                    <span class="priority-name code-text">{{ name }}</span>
                                    <span class="priority-actions">
                                        <TButton size="small" variant="text" :disabled="index === 0" @click="moveSource(group.kind, index, -1)">上移</TButton>
                                        <TButton
                                            size="small"
                                            variant="text"
                                            :disabled="index === settings.scrapeSettings.sourcePriority[group.kind].length - 1"
                                            @click="moveSource(group.kind, index, 1)"
                                        >
                                            下移
                                        </TButton>
                                        <TButton size="small" variant="text" theme="danger" title="从优先级里移除" @click="removeSource(group.kind, index)">移除</TButton>
                                    </span>
                                </li>
                            </ul>

                            <!-- 自由增删：留空表示该组不限顺序，按注册表顺序补在后面 -->
                            <div class="priority-add">
                                <TSelect
                                    :model-value="pendingOf(group.kind)"
                                    :options="sourceOptions(group.kind)"
                                    placeholder="添加数据源"
                                    size="small"
                                    @update:model-value="(value: string) => setPending(group.kind, value)"
                                />
                                <TButton size="small" variant="outline" :disabled="!pendingOf(group.kind)" @click="addSource(group.kind)">添加</TButton>
                            </div>
                        </div>
                    </div>

                    <div class="section-head section-head--sub">
                        <h2>字段来源</h2>
                        <p>有码 / 无码分开配置。默认全部来源：按对应类型的源顺序取第一个有值的源；多选可以同时保留多个来源，取消勾选某个源就不会从它取这个字段；全部取消等于恢复全部来源。</p>
                    </div>
                    <div class="field-source-columns">
                        <div v-for="group in priorityGroups" :key="`fields-${group.kind}`" class="field-source-card">
                            <div class="library-field-head">
                                <span class="library-dot" :class="group.kind === 'censored' ? 'is-censored' : 'is-uncensored'" />
                                <h3>{{ group.label }} · 字段来源</h3>
                            </div>
                            <div class="field-source-grid is-single">
                                <div v-for="field in sourceFieldKeys" :key="field" class="field-source">
                                    <label>{{ fieldLabel(field) }}</label>
                                    <TSelect
                                        :model-value="fieldSourceValue(group.kind, field)"
                                        multiple
                                        clearable
                                        :min-collapsed-num="2"
                                        placeholder="全部来源（按顺序）"
                                        @update:model-value="(value: unknown) => setFieldSource(group.kind, field, value)"
                                    >
                                        <TOption v-for="name in sourceNamesByKind(group.kind)" :key="name" :value="name" :label="name" />
                                    </TSelect>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="section-head section-head--sub">
                        <h2>演员资料补全</h2>
                        <p>演员详情页右上角「补全」和批量更新演员任务使用的数据源；各源字段丰富度不同，切换后对下一次补全生效。</p>
                    </div>
                    <TForm :label-width="140" class="settings-form">
                        <TFormItem label="补全源">
                            <TSelect v-model="settings.scrapeSettings.actorSource" style="width: 340px; max-width: 100%">
                                <TOption value="JAVRATE" label="JAVRATE（最全：生日 / 星座 / 三围 / 特征 / 简介）" />
                                <TOption value="JAVBUS" label="JAVBUS（生日 / 身高 / 三围 / 出生地 / 爱好）" />
                                <TOption value="JAVDB" label="JAVDB（别名 / 头像，需 JAVDB Cookie）" />
                            </TSelect>
                            <span class="field-hint">JAVRATE 资料最全但需要 JavRate Cookie；JAVBUS 基础资料齐全且通常可直接访问。</span>
                        </TFormItem>
                    </TForm>
                </template>

                <template v-else-if="currentTab === 'rename'">
                    <div class="form-block">
                        <h3>命名与归档</h3>
                        <TForm :label-width="140" class="settings-form">
                            <TFormItem label="目录命名模板">
                                <TInput v-model="settings.scrapeSettings.folderNameTemplate" placeholder="$code $title" />
                                <span class="field-hint">支持 $code、$title、$actor、$year 四个变量</span>
                            </TFormItem>
                            <div class="form-grid">
                                <TFormItem label="每部一个子目录">
                                    <TSwitch v-model="settings.scrapeSettings.subfolderPerMovie" />
                                    <span class="field-hint">
                                        {{ settings.scrapeSettings.subfolderPerMovie ? '库/模板名/ 里放 番号.mp4、番号.nfo、fanart.jpg' : '整库平铺：模板名.mp4、模板名.nfo、模板名-fanart.jpg 都放在库目录' }}
                                    </span>
                                </TFormItem>
                                <TFormItem label="按模板重命名">
                                    <TSwitch v-model="settings.scrapeSettings.applyFolderRename" />
                                    <span class="field-hint">关闭后整理只补资料与图片，视频留在原目录、目录名不变</span>
                                </TFormItem>
                                <TFormItem label="删除原始文件夹">
                                    <!-- 不移动文件就删原目录等于删片源，所以这个开关必须挂在重命名之下 -->
                                    <TSwitch v-model="settings.scrapeSettings.deleteSourceFolder" :disabled="!settings.scrapeSettings.applyFolderRename" />
                                    <span class="field-hint">
                                        {{ settings.scrapeSettings.applyFolderRename ? '目录内无视频或仅剩小文件时删除' : '需先开启「按模板重命名」' }}
                                    </span>
                                </TFormItem>
                            </div>
                        </TForm>
                    </div>
                </template>

                <template v-else-if="currentTab === 'covers'">
                    <div class="form-block">
                        <TForm :label-width="140" class="settings-form">
                            <div class="form-grid">
                                <TFormItem label="人脸识别裁剪">
                                    <TSwitch v-model="settings.scrapeSettings.enableFaceCrop" />
                                    <span class="field-hint">无码片按人脸位置裁出竖版海报</span>
                                </TFormItem>
                                <TFormItem label="人脸置信度">
                                    <TInputNumber
                                        v-model="settings.scrapeSettings.faceConfidence"
                                        :min="0"
                                        :max="100"
                                        :disabled="!settings.scrapeSettings.enableFaceCrop"
                                        class="number-input"
                                    >
                                        <template #suffix>%</template>
                                    </TInputNumber>
                                    <span class="field-hint">数值越高越严格，推荐 20</span>
                                </TFormItem>
                            </div>
                        </TForm>
                    </div>
                </template>

            </section>
        </div>

        <ClientOnly>
            <TDialog
                v-model:visible="javdbDialog"
                header="JAVDB 账号登录"
                width="420"
                confirm-btn="登录"
                :confirm-btn-loading="javdbLogging"
                @confirm="submitJavdbLogin"
            >
                <div style="display: flex; flex-direction: column; gap: 12px">
                    <p style="margin: 0; color: var(--app-muted); font-size: 12px; line-height: 1.6">
                        使用上方填写的账号密码登录 JAVDB；点击验证码图片可刷新。
                    </p>
                    <div style="display: flex; align-items: center; gap: 12px">
                        <img
                            v-if="javdbCaptchaImage"
                            :src="javdbCaptchaImage"
                            alt="JAVDB 验证码"
                            title="点击刷新验证码"
                            style="height: 44px; border: 1px solid var(--app-line); border-radius: 8px; cursor: pointer"
                            @click="loadJavdbCaptcha"
                        />
                        <TInput v-model="javdbCaptcha" placeholder="输入图形验证码" style="flex: 1" @enter="submitJavdbLogin" />
                    </div>
                    <p v-if="javdbLoginError" style="margin: 0; color: var(--app-danger); font-size: 12px">{{ javdbLoginError }}</p>
                </div>
            </TDialog>
        </ClientOnly>
    </div>
</template>

<script setup lang="ts">
import { CheckIcon } from 'tdesign-icons-vue-next'
import type { FetchOptions } from 'nuxt/app'
import { MessagePlugin } from 'tdesign-vue-next'
import { createEmptyAppSettings, normalizeFieldSourceList, normalizeFieldSources, pickSettings, SCRAPE_BASIC_FIELDS, SCRAPE_COLLECT_FIELDS, SCRAPE_COVER_FIELDS, SCRAPE_MULTI_FIELDS, SCRAPE_RENAME_FIELDS, SCRAPE_SOURCE_FIELDS, SOURCE_FIELD_KEYS } from '../../../types.ts'
import type { SourceFieldKey } from '../../../types.ts'

useHead({ title: '系统设置' })

const settings = ref<AppSettings>(createEmptyAppSettings())

/*
 * 删除原始文件夹依赖「按模板重命名」：关掉重命名时同时把它置否，
 * 否则页面上会留着一个灰掉但仍是「开」的开关。
 */
watch(
    () => settings.value.scrapeSettings.applyFolderRename,
    (renamed) => {
        if (!renamed) settings.value.scrapeSettings.deleteSourceFolder = false
    }
)

/**
 * 设置分区。数据源与过滤规则本质都是刮削行为的一部分，
 * 因此归到「刮削」组下，而不是与刮削参数平铺成同级。
 */
const sections = [
    // 扫描选项 = 扫描范围 + 三条过滤规则，源目录由媒体库决定，这里不再配置
    { key: 'scrape', label: '扫描选项', hint: '扫描范围与过滤规则', group: '刮削' },
    { key: 'sources', label: '数据源', hint: '各站点地址', group: '刮削' },
    { key: 'collect', label: '采集选项', hint: '请求标识与各站 Cookie', group: '刮削' },
    { key: 'multi', label: '多源抓取', hint: '源顺序与字段来源', group: '刮削' },
    { key: 'rename', label: '重命名', hint: '命名模板与归档方式', group: '刮削' },
    // 封面处理对所有影片通用（有码/无码/国产都走同一套裁剪），不再挂在刮削参数里
    { key: 'covers', label: '封面处理', hint: '人脸裁剪与竖版封面', group: '刮削' }
]

/** 刮削相关的分区：只有在这几个页里才显示页内导航 */
const SCRAPE_KEYS = ['scrape', 'sources', 'collect', 'multi', 'rename', 'covers']
const isScrapeTab = computed(() => SCRAPE_KEYS.includes(currentTab.value))

const currentSection = computed(() => sections.find((section) => section.key === currentTab.value) || sections[0])

/** 每页一句话说清这里能改什么 */
const SUBTITLES: Record<string, string> = {
    library: '每个库对应一个目录；扫描结果入库，重启后不用重扫。顺序决定首页与顶栏的先后。',
    playback: '实时转码、画质与并发；改完对新的播放会话生效。',
    appearance: '站点名称、主题与登录验证码；保存后立即生效。',
    scrape: '扫描范围与过滤规则，决定哪些文件会进待整理。',
    sources: '各数据源的站点地址；换镜像或加速域名只改这里。',
    collect: '请求标识与各数据源 Cookie；抓取时携带，只发送给对应站点。',
    multi: '多源抓取的源优先级，以及有码 / 无码各自的字段来源。',
    rename: '按模板生成影片目录名，并决定归档后怎么处理原目录。',
    covers: '封面裁剪与人脸检测参数，对所有影片统一生效。'
}
const sectionSubtitle = computed(() => SUBTITLES[currentTab.value] || '调整扫描、刮削与归档行为。保存后立即生效，密钥只从环境变量读取。')

/*
 * 分区由调用方的路由决定：/system/library、/system/scrape/sources …
 * 组件本身不读路由，页面只负责把「当前分区」传进来。
 */
const props = defineProps<{ section: string }>()
const currentTab = computed(() => (sections.some((section) => section.key === props.section) ? props.section : sections[0].key))

/**
 * 页内导航的地址：刮削那五个分区现在挂在 /system/scrape/ 下面，
 * 其它分区（媒体库/播放/外观）仍是 /system/<key>。
 */
const goTab = (key: string): void => {
    void navigateTo(isScrapeTab.value ? `/system/scrape/${key}` : `/system/${key}`)
}

const saving = ref(false)

/* ---------- JAVDB 账号密码登录（账号密码不落盘，登录后只把 Cookie 填进设置） ---------- */
const javdbAccount = ref('')
const javdbPassword = ref('')
const javdbDialog = ref(false)
const javdbCaptchaId = ref('')
const javdbCaptchaImage = ref('')
const javdbCaptcha = ref('')
const javdbLoading = ref(false)
const javdbLogging = ref(false)
const javdbLoginError = ref('')

const loadJavdbCaptcha = async (): Promise<void> => {
    javdbLoading.value = true
    javdbLoginError.value = ''
    try {
        const res = (await $fetch('/api/javdb/captcha')) as { id?: string; image?: string }
        javdbCaptchaId.value = res.id || ''
        javdbCaptchaImage.value = res.image || ''
        javdbCaptcha.value = ''
        if (!res.id || !res.image) javdbLoginError.value = '没有拿到验证码，请重试'
    } catch (err) {
        javdbLoginError.value = toErrorMessage(err, '获取 JAVDB 验证码失败')
    } finally {
        javdbLoading.value = false
    }
}

const openJavdbLogin = async (): Promise<void> => {
    if (!javdbAccount.value.trim() || !javdbPassword.value) {
        MessagePlugin.warning('请先填写 JAVDB 账号和密码')
        return
    }
    javdbDialog.value = true
    javdbLoginError.value = ''
    await loadJavdbCaptcha()
}

const submitJavdbLogin = async (): Promise<void> => {
    if (javdbLogging.value) return
    if (!javdbCaptcha.value.trim()) {
        javdbLoginError.value = '请输入图形验证码'
        return
    }
    javdbLogging.value = true
    javdbLoginError.value = ''
    try {
        const res = (await $fetch('/api/javdb/login', {
            method: 'POST',
            body: {
                id: javdbCaptchaId.value,
                username: javdbAccount.value.trim(),
                password: javdbPassword.value,
                captcha: javdbCaptcha.value.trim()
            }
        } as FetchOptions)) as { cookie?: string }
        if (!res.cookie) throw new Error('登录成功但未返回 Cookie')
        settings.value.scrapeSettings.javdbCookie = res.cookie
        javdbDialog.value = false
        await MessagePlugin.success('JAVDB 登录成功，Cookie 已填入，请点击保存设置')
    } catch (err) {
        javdbLoginError.value = toErrorMessage(err, 'JAVDB 登录失败')
        await loadJavdbCaptcha()
    } finally {
        javdbLogging.value = false
    }
}


const genreText = ref('')
const codeText = ref('')
const replaceText = ref('')
/** 规则卡片上的条数：空行不算 */
const lineCount = (text: string): number => text.split('\n').filter((line) => line.trim().length > 0).length
const splitLine = (value: string): string[] =>
    value
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)

const request = useRequestFetch()

/** 数据源列表：用于补全源顺序、字段来源下拉 */
const dataSources = ref<{ censored: DataSourceInfo[]; uncensored: DataSourceInfo[] }>({ censored: [], uncensored: [] })
/** 数据源列表只拉一次；切到相关分区时才请求 */
const dataSourcesLoaded = ref(false)
const priorityGroups = [
    { kind: 'censored' as const, label: '有码影片' },
    { kind: 'uncensored' as const, label: '无码影片' }
]
const sourceFieldKeys: readonly SourceFieldKey[] = SOURCE_FIELD_KEYS
const fieldLabels: Record<SourceFieldKey, string> = {
    title: '标题',
    plot: '简介',
    actors: '演员',
    genres: '类别',
    releaseDate: '发行日期',
    runtime: '时长',
    series: '系列',
    director: '导演',
    studio: '发行商',
    maker: '制作商',
    posterUrl: '海报地址',
    fanartUrl: '背景地址'
}

/** 字段显示名；模板里用函数避免索引类型推断问题 */
const fieldLabel = (field: SourceFieldKey): string => fieldLabels[field] || field

/** 某类型可用的数据源名（有码 / 无码各自的候选） */
const sourceNamesByKind = (kind: PriorityKind): string[] => dataSources.value[kind].map((item) => item.name)

/** 某字段某类型当前勾选的来源；未配置 / 空数组 = 默认全部该类型可用来源 */
const fieldSourceValue = (kind: PriorityKind, field: SourceFieldKey): string[] => {
    const names = sourceNamesByKind(kind)
    const list = normalizeFieldSourceList(settings.value.scrapeSettings.fieldSources?.[kind]?.[field]).filter(
        (name) => names.length === 0 || names.includes(name)
    )
    return list.length ? list : names
}

/** 多选变化后写回：全选或全不选都清空配置，恢复「全部来源按顺序」 */
const setFieldSource = (kind: PriorityKind, field: SourceFieldKey, value: unknown): void => {
    const names = sourceNamesByKind(kind)
    const selected = normalizeFieldSourceList(value).filter((name) => names.length === 0 || names.includes(name))
    const all = normalizeFieldSources(settings.value.scrapeSettings.fieldSources)
    const next = Object.fromEntries(Object.entries(all[kind] || {}).filter(([key]) => key !== field))
    if (selected.length && selected.length !== names.length) next[field] = selected
    settings.value.scrapeSettings.fieldSources = { ...all, [kind]: next }
}

/** 只保留非空白名单，空数组视为全部来源 */
const cleanFieldSourceMap = (map: Record<string, unknown> | undefined): Record<string, SiteKey[]> =>
    Object.fromEntries(
        Object.entries(map || {})
            .map(([field, value]) => [field, normalizeFieldSourceList(value)] as const)
            .filter(([, list]) => list.length > 0)
    )

/** 用当前可用源补全顺序：保留已配置的相对顺序，未列出的按内置顺序接在后面 */
const normalizeOrder = (current: SiteKey[] | undefined, available: string[]): SiteKey[] => {
    const kept = (current || []).filter((name) => available.includes(name))
    return [...kept, ...available.filter((name) => !kept.includes(name as SiteKey))] as SiteKey[]
}

/** 上移 / 下移一个数据源 */
/** 添加下拉里待选的源（每组各自一份） */
type PriorityKind = 'censored' | 'uncensored'
const pendingSource = reactive<Record<PriorityKind, string>>({ censored: '', uncensored: '' })

const pendingOf = (kind: PriorityKind): string => pendingSource[kind]
const setPending = (kind: PriorityKind, value: string): void => {
    pendingSource[kind] = value
}

/** 还没进优先级的源，按字母序给下拉 */
const sourceOptions = (kind: PriorityKind): { label: string; value: string }[] => {
    const used = new Set<string>(settings.value.scrapeSettings.sourcePriority[kind] || [])
    return sourceNamesByKind(kind)
        .filter((name) => !used.has(name))
        .map((name) => ({ label: name, value: name }))
}

const addSource = (kind: PriorityKind): void => {
    const name = pendingSource[kind]
    if (!name) return
    const list = settings.value.scrapeSettings.sourcePriority[kind]
    if (!list.includes(name as SiteKey)) list.push(name as SiteKey)
    pendingSource[kind] = ''
}

const removeSource = (kind: PriorityKind, index: number): void => {
    settings.value.scrapeSettings.sourcePriority[kind].splice(index, 1)
}

const moveSource = (kind: 'censored' | 'uncensored', index: number, delta: number): void => {
    const list = settings.value.scrapeSettings.sourcePriority[kind]
    const target = index + delta
    if (target < 0 || target >= list.length) return
    const [item] = list.splice(index, 1)
    list.splice(target, 0, item)
}

/**
 * 按当前分区拉自己的接口：/api/settings/{scrape|sources|covers|rules}。
 * 分区接口只回自己那几个键，这里合并进同一份 settings，模板照旧按一份对象取值。
 */
const load = async (): Promise<void> => {
    const res = (await request(`/api/settings/${currentTab.value}`)) as Partial<AppSettings>
    if (res.scrapeSettings) {
        Object.assign(settings.value.scrapeSettings, res.scrapeSettings)
        if ('fieldSources' in res.scrapeSettings) {
            settings.value.scrapeSettings.fieldSources = normalizeFieldSources((res.scrapeSettings as { fieldSources?: unknown }).fieldSources)
        }
    }
    if (res.excludedGenres) genreText.value = res.excludedGenres.join('\n')
    if (res.uncensoredCodePatterns) codeText.value = res.uncensoredCodePatterns.join('\n')
    if (res.filenameReplaceRules) replaceText.value = res.filenameReplaceRules.join('\n')

    // 数据源列表只在「多源抓取」页用得到（源顺序与字段来源的候选），别页不必付这次请求
    if (currentTab.value === 'multi') await loadDataSources()
}

const loadDataSources = async (): Promise<void> => {
    if (dataSourcesLoaded.value) return
    try {
        const ds = (await request('/api/datasources')) as { censored: DataSourceInfo[]; uncensored: DataSourceInfo[] }
        dataSourcesLoaded.value = true
        dataSources.value = ds
        if (!settings.value.scrapeSettings.sourcePriority) {
            settings.value.scrapeSettings.sourcePriority = { censored: [], uncensored: [] }
        }
        settings.value.scrapeSettings.sourcePriority.censored = normalizeOrder(
            settings.value.scrapeSettings.sourcePriority.censored,
            ds.censored.map((item) => item.name)
        )
        settings.value.scrapeSettings.sourcePriority.uncensored = normalizeOrder(
            settings.value.scrapeSettings.sourcePriority.uncensored,
            ds.uncensored.map((item) => item.name)
        )
    } catch {
        /* 数据源列表不可用时保留已配置顺序 */
    }
}
await load()
// 分区就是子路由：切 tab 时组件不会重建，得按新分区拉一次自己的接口
watch(currentTab, () => void load())

/** 只提交本页字段：分区接口按白名单落盘，别页的配置不会跟着被写一遍 */
const buildPayload = (): Record<string, unknown> => {
    const scrape = settings.value.scrapeSettings
    switch (currentTab.value) {
        case 'scrape':
            return {
                scrapeSettings: pickSettings(scrape, SCRAPE_BASIC_FIELDS),
                excludedGenres: splitLine(genreText.value),
                uncensoredCodePatterns: splitLine(codeText.value),
                filenameReplaceRules: splitLine(replaceText.value)
            }
        case 'sources':
            return { scrapeSettings: pickSettings(scrape, SCRAPE_SOURCE_FIELDS) }
        case 'collect':
            return { scrapeSettings: pickSettings(scrape, SCRAPE_COLLECT_FIELDS) }
        case 'multi': {
            const fields = normalizeFieldSources(scrape.fieldSources)
            return {
                scrapeSettings: {
                    ...pickSettings(scrape, SCRAPE_MULTI_FIELDS),
                    fieldSources: {
                        censored: cleanFieldSourceMap(fields.censored),
                        uncensored: cleanFieldSourceMap(fields.uncensored)
                    }
                }
            }
        }
        case 'rename':
            return { scrapeSettings: pickSettings(scrape, SCRAPE_RENAME_FIELDS) }
        case 'covers':
            return { scrapeSettings: pickSettings(scrape, SCRAPE_COVER_FIELDS) }
        default:
            return {}
    }
}

/** 保存当前分区 */
const save = async () => {
    saving.value = true
    try {
        await $fetch(`/api/settings/${currentTab.value}`, { method: 'POST', body: buildPayload() } as FetchOptions)
        await MessagePlugin.success('设置已保存')
    } catch (err) {
        MessagePlugin.error(toErrorMessage(err, '保存失败'))
    } finally {
        saving.value = false
    }
}

</script>

<style scoped>
.settings-actions {
    display: flex;
    align-items: center;
    gap: 14px;
}

/* 刮削页内导航改成内容区顶部的标签条，不再占第二列侧栏；内容区因此明显变宽 */
.settings-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-items: start;
}

.settings-layout.is-single {
    grid-template-columns: minmax(0, 1fr);
}

.settings-nav {
    position: static;
    display: flex;
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: rgb(255 255 255 / 55%);
}

.nav-group {
    display: flex;
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
}

.nav-group + .nav-group {
    padding-left: 8px;
    border-left: 1px solid var(--app-line);
}

/* 标签条上不重复显示「刮削」组名：整条都属于刮削 */
.nav-group-title {
    display: none;
}

.nav-entry {
    display: inline-flex;
    align-items: center;
    flex: 0 0 auto;
    padding: 7px 13px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--app-muted);
    white-space: nowrap;
    cursor: pointer;
    transition: background 160ms ease,
    color 160ms ease;
}

.nav-entry:hover {
    background: var(--app-surface-soft);
    color: var(--app-ink);
}

.nav-entry:focus-visible {
    outline: 2px solid var(--app-gold);
    outline-offset: 2px;
}

.nav-entry.is-active {
    border-color: var(--app-gold-line);
    background: var(--app-gold-soft);
    color: var(--app-gold-ink);
}

.nav-entry-label {
    font-size: 12px;
    font-weight: 600;
}

.nav-foot {
    display: none;
}

/* ---------- 过滤规则 ---------- */
/* 三张规则表并排：一眼能看到「跳过什么 / 哪些算无码 / 文件名清理」三件事 */
.rule-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 14px;
}

.rule-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px 16px;
    border: 1px solid var(--app-line);
    border-radius: 12px;
    background: var(--app-surface-raised);
}

.rule-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
}

.rule-head h3 {
    margin: 0;
    color: var(--app-ink);
    font-family: var(--font-display);
    font-size: 14px;
}

.rule-head p {
    margin: 4px 0 0;
    color: var(--app-muted);
    font-size: 11px;
    line-height: 1.6;
}

.rule-head code {
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--app-surface-soft);
    font-family: var(--font-mono);
    font-size: 10px;
}

/* 条数是编辑时的即时反馈，用等宽字体弱化存在感 */
.rule-count {
    flex: 0 0 auto;
    padding: 2px 8px;
    border: 1px solid var(--app-line);
    border-radius: 999px;
    color: var(--app-muted);
    font-family: var(--font-mono);
    font-size: 11px;
}

/*
 * 规则编辑框用 TTextarea：边框、底色、焦点态、暗色全部由 TDesign 的 token 提供，
 * 这里只补等宽字体与高度，让三张卡片看起来一致。
 */
.rule-input :deep(.t-textarea__inner) {
    min-height: 236px;
    padding: 10px 12px;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.7;
    resize: vertical;
}

/*
 * 中等宽度只能排两列时，第三张（文件名替换，条目最少）铺满整行，
 * 避免右下角空一块、观感像漏了一张卡。
 */
@media (max-width: 1280px) and (min-width: 861px) {
    .rule-card:nth-child(3) {
        grid-column: 1 / -1;
    }

    .rule-card:nth-child(3) .rule-input :deep(.t-textarea__inner) {
        min-height: 168px;
    }
}

@media (max-width: 860px) {
    .rule-grid {
        grid-template-columns: minmax(0, 1fr);
    }

    .rule-input :deep(.t-textarea__inner) {
        min-height: 190px;
    }
}

.section-head {
    margin-bottom: 20px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--app-line);
}

.section-head h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.015em;
}

.section-head p {
    max-width: 70ch;
    margin: 5px 0 0;
    color: var(--app-muted);
    font-size: 13px;
}

.section-head code {
    padding: 1px 4px;
    border-radius: 4px;
    background: var(--app-surface-soft);
    font-family: var(--font-mono);
    font-size: 11px;
}


.settings-form {
    max-width: 880px;
}

.settings-form :deep(.t-form__item) {
    margin-bottom: 14px !important;
}

.settings-form :deep(.t-form__label) {
    color: var(--app-muted);
    font-size: 13px;
}

.settings-form :deep(.t-input),
.settings-form :deep(.t-input-number) {
    border-radius: 9px;
}

/* 单列布局：字段说明需要整行宽度，两列会把开关和说明挤到一起 */
.form-grid {
    display: grid;
    /* 开关类设置一行放得下两项就并排，宽屏不再一列一列往下堆 */
    grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
    gap: 4px 24px;
}

/* row 模式加减按钮占去约 64px，160px 会把数值挤成截断显示 */
.number-input {
    width: 172px;
}

.number-input :deep(.t-input-number__decrease),
.number-input :deep(.t-input-number__increase) {
    flex: 0 0 30px;
}

.number-input :deep(.t-input__suffix) {
    flex: 0 0 auto;
    white-space: nowrap;
}

.source-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

/* 字段说明：控件下方独占一行，不挤占标签列 */
.settings-form :deep(.t-form__controls-content) {
    flex-wrap: wrap;
}

.block-sub {
    margin: 26px 0 14px;
    padding-top: 20px;
    border-top: 1px solid var(--app-line);
    color: var(--app-ink);
    font-size: 14px;
}

.block-hint {
    margin: 0 0 16px;
    color: var(--app-muted);
    font-size: 12px;
}


/* 多源顺序与字段来源：接在数据源地址下方，属同一分区 */
.section-head--sub {
    margin-top: 26px;
    padding-top: 20px;
    border-top: 1px solid var(--app-line);
}

.priority-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

.priority-card {
    padding: 14px 16px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-raised);
}

.priority-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
}

.priority-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 10px;
    border: 1px solid var(--app-line);
    border-radius: 8px;
    background: var(--app-surface-soft);
}

.priority-index {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    border-radius: 999px;
    background: var(--app-gold-soft);
    color: #7a4e0a;
    font-family: var(--font-mono);
    font-size: 11px;
}

.priority-name {
    flex: 1;
    color: var(--app-ink-soft);
    font-size: 13px;
}

.priority-add {
    display: flex;
    gap: 8px;
    margin-top: 10px;
}

.priority-actions {
    display: flex;
    flex: 0 0 auto;
    gap: 2px;
}

/* 文字按钮自带内边距太宽，优先级列表一窄就把名字挤走 */
.priority-actions :deep(.t-button) {
    padding: 0 6px;
    font-size: 11px;
}

.field-source-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 18px;
}

.field-source-grid.is-single {
    grid-template-columns: minmax(0, 1fr);
}

.field-source-columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    align-items: start;
}

.field-source-card {
    padding: 14px 16px;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-raised);
}

.field-source-card .library-field-head {
    margin-bottom: 10px;
}

.field-source-card .field-source {
    justify-content: flex-start;
}

.field-source-card .field-source label {
    flex: 0 0 64px;
}

.field-source-card .field-source :deep(.t-select) {
    flex: 1;
    width: auto;
    min-width: 0;
}

.javdb-login-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    width: 100%;
}

.field-source {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.field-source label {
    color: var(--app-muted);
    font-size: 13px;
    white-space: nowrap;
}

.field-source :deep(.t-select) {
    width: 260px;
}

.source-card {
    padding: 14px;
    border: 1px solid var(--app-line);
    border-radius: 12px;
    background: var(--app-surface-soft);
}

.source-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
}

.source-name {
    color: var(--app-ink);
    font-size: 11px;
    font-weight: 700;
}

.source-hint {
    color: var(--app-faint);
    font-size: 11px;
}

.section-head--split {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
}

/* 媒体库列表：一行一个库，右侧放扫描 / 编辑 / 删除 */

/* ---------- 定时扫描 ---------- */

@media (max-width: 720px) {
    .section-head--split {
        flex-direction: column;
    }

    .library-card {
        flex-direction: column;
        align-items: flex-start;
    }

    .library-order {
        display: flex;
        flex-direction: column;
        gap: 2px;
        margin-right: 12px;
    }

}

/* 转码画质下拉：和数字输入保持同一宽度，表单行不会一长一短 */

/* ffmpeg 运行状态：就绪是绿色，缺失是琥珀色提示 */

/* 编码器检测：标题区 + 逐行状态 */

@media (max-width: 720px) {
    .encoder-row {
        flex-wrap: wrap;
        gap: 6px;
    }

    .encoder-note {
        margin-left: 17px;
        width: 100%;
    }
}

.task-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
}

.task-status {
    display: flex;
    flex-direction: column;
    gap: 3px;
    align-items: flex-start;
}

.task-status small {
    color: var(--app-faint);
    font-size: 11px;
    line-height: 1.2;
}

/* 任务表限高，让下方的刮削日志不用滚过 100 条才能看到 */
.task-table {
    max-height: 340px;
    overflow-y: auto;
}

.task-table :deep(td) {
    padding: 9px 10px !important;
    border-color: var(--app-line) !important;
}

.task-table :deep(th) {
    background: var(--app-surface-soft) !important;
    color: var(--app-muted) !important;
    font-size: 12px !important;
    font-weight: 600 !important;
}

/* 刮削日志：等宽时间 + 级别底色，便于快速定位失败 */
.log-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    margin-top: 26px;
    padding-top: 20px;
    border-top: 1px solid var(--app-line);
}

.log-head h3 {
    margin: 0;
    color: var(--app-ink);
    font-size: 14px;
}

.log-head p {
    margin: 4px 0 0;
    color: var(--app-muted);
    font-size: 11px;
}

.log-actions {
    display: flex;
    gap: 8px;
}

.log-list {
    display: flex;
    flex-direction: column;
    max-height: 360px;
    margin-top: 10px;
    overflow-y: auto;
    border: 1px solid var(--app-line);
    border-radius: var(--app-radius-md);
    background: var(--app-surface-raised);
}

.log-row {
    display: grid;
    grid-template-columns: 122px 52px 92px 96px minmax(0, 1fr);
    gap: 10px;
    align-items: center;
    padding: 7px 12px;
    border-bottom: 1px solid var(--app-line);
    font-size: 11px;
}

.log-row:last-child {
    border-bottom: 0;
}

.log-row.is-error {
    background: #fdf1f0;
}

.log-row.is-warn {
    background: #fdf8ec;
}

.log-time {
    color: var(--app-faint);
    font-family: var(--font-mono);
}

.log-level {
    color: var(--app-muted);
}

.log-row.is-error .log-level {
    color: #b23a32;
    font-weight: 600;
}

.log-row.is-warn .log-level {
    color: #8a6212;
    font-weight: 600;
}

.log-code {
    color: var(--app-ink-soft);
    font-size: 11px;
}

.log-stage {
    color: var(--app-muted);
}

.log-message {
    overflow: hidden;
    color: var(--app-ink-soft);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.log-empty {
    padding: 22px;
    color: var(--app-muted);
    font-size: 12px;
    text-align: center;
}

@media (max-width: 720px) {
    /* 刮削标签条保持单行横滑，每个分组也不能在内部折成两层。 */
    .settings-nav {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
    }

    .settings-nav::-webkit-scrollbar {
        display: none;
    }

    .nav-group {
        flex: none;
        flex-wrap: nowrap;
    }

    .nav-entry {
        min-height: 40px;
    }

    .settings-actions {
        width: 100%;
        justify-content: space-between;
    }

    .form-grid,
    .source-grid,
    .priority-grid,
    .field-source-columns,
    .field-source-grid {
        grid-template-columns: minmax(0, 1fr);
    }

    /* 小屏标签置顶，把完整宽度留给输入控件。 */
    .settings-form :deep(.t-form__item) {
        display: block;
    }

    .settings-form :deep(.t-form__label) {
        justify-content: flex-start;
        width: 100% !important;
        height: auto;
        margin: 0 0 6px;
        padding: 0;
        font-size: 12px !important;
        text-align: left;
    }

    .settings-form :deep(.t-form__controls) {
        width: 100%;
        min-width: 0;
        margin: 0 !important;
    }

    .number-input,
    .theme-select,
    .quality-select,
    .scan-select {
        width: 100%;
        max-width: 100%;
    }

    .field-source {
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
    }

    .field-source-card .field-source label {
        flex: 0 0 auto;
    }

    .field-source :deep(.t-select) {
        width: 100%;
    }

    .priority-add :deep(.t-select) {
        flex: 1;
        min-width: 0;
    }

    .priority-actions :deep(.t-button) {
        min-width: 40px;
        min-height: 32px;
        padding: 0 8px;
    }

}

@media (max-width: 420px) {

    .settings-actions :deep(.t-button) {
        width: 100%;
    }

    .source-head {
        align-items: flex-start;
        flex-direction: column;
        gap: 3px;
    }
}
</style>
