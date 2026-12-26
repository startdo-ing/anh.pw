<script lang="ts">
  import { Button } from "@ui-sdk/svelte/button"
  import { Field, FieldLabel } from "@ui-sdk/svelte/field"
  import { Input, InputClear, InputGroup } from "@ui-sdk/svelte/input"
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from "@ui-sdk/svelte/segmented-control"
  import { Switch, SwitchThumb } from "@ui-sdk/svelte/switch"
  import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs"
  import { onMount } from "svelte"
  import SiteIcon, { type IconName } from "./SiteIcon.svelte"
  import {
    buildPossePreview,
    CAPABILITIES,
    type CapabilityCategory,
    computeTaskProgress,
    type FeaturesTelemetry,
    FORMAT_DEMOS,
    filterCapabilities,
    GARDEN_REFS,
    type GardenTaskItem,
    INITIAL_GARDEN_TASKS,
    type MaturityDemoId,
    PILLARS,
    PROTOCOL_DEMOS,
    type ProtocolModeId,
    pickText,
    resolveFallbackDemo,
    resolveTrustState,
    STACK_NODES,
    type StackNodeId,
    VISIBILITY_DEMOS,
    type VisibilityDemoId,
  } from "../lib/features/featuresCatalog"
  import type { Locale } from "../lib/i18n/locale"
  import type { ContentType } from "../lib/models/content"
  import { readTheme, THEME_CHANGE_EVENT, type Theme, toggleTheme } from "../lib/theme"
  import { mountUiSdkAgent } from "../lib/ui/agentBridge"

  interface Props {
    locale: Locale
    eyebrow: string
    title: string
    lede: string
    isAdmin: boolean
    telemetry: FeaturesTelemetry
    customIntroHtml?: string
  }

  const { locale, eyebrow, title, lede, isAdmin, telemetry, customIntroHtml = "" }: Props = $props()

  let rawPillar = $state<string | null>("stream")
  let rawFormat = $state<string | null>("article")
  let rawVisibility = $state<string | null>("public")
  let rawMaturity = $state<string | null>("budding")
  let rawProtocol = $state<string | null>("markdown")
  let rawCategory = $state<string | null>("all")
  let rawRequestedLocale = $state<string | null>("zh")
  let rawStackNode = $state<string | null>("app")
  let rawDemoCols = $state<string | null>("2")

  let spaceLocked = $state(false)
  let promotedDraft = $state(false)
  let gardenTasks = $state<GardenTaskItem[]>(INITIAL_GARDEN_TASKS.map((item) => ({ ...item })))
  let activeRefId = $state<string>(GARDEN_REFS[0]?.id ?? "ref-graph")
  let copiedProtocol = $state(false)

  let posseX = $state(true)
  let posseFacebook = $state(false)
  let posseZalo = $state(true)
  let posseLinkedin = $state(true)
  let trustApprovals = $state(2)

  let demoSidebarOpen = $state(true)
  let demoAvailableEn = $state(true)
  let demoAvailableZh = $state(false)
  let searchQuery = $state("")
  let currentTheme = $state<Theme>("light")

  const activeFormat = $derived((rawFormat ?? "article") as ContentType)
  const activeVisibility = $derived((rawVisibility ?? "public") as VisibilityDemoId)
  const activeMaturity = $derived((rawMaturity ?? "budding") as MaturityDemoId)
  const activeProtocol = $derived((rawProtocol ?? "markdown") as ProtocolModeId)
  const activeCategory = $derived((rawCategory ?? "all") as CapabilityCategory)
  const requestedLocale = $derived((rawRequestedLocale ?? "zh") as Locale)
  const activeStackNodeId = $derived((rawStackNode ?? "app") as StackNodeId)
  const activeDemoCols = $derived((rawDemoCols ?? "2") as "1" | "2" | "3" | "A")

  const selectedFormat = $derived(
    FORMAT_DEMOS.find((item) => item.id === activeFormat) ?? FORMAT_DEMOS[0],
  )
  const selectedVisibility = $derived(
    VISIBILITY_DEMOS.find((item) => item.id === activeVisibility) ?? VISIBILITY_DEMOS[0],
  )
  const selectedRef = $derived(
    GARDEN_REFS.find((item) => item.id === activeRefId) ?? GARDEN_REFS[0],
  )
  const selectedProtocol = $derived(
    PROTOCOL_DEMOS.find((item) => item.id === activeProtocol) ?? PROTOCOL_DEMOS[0],
  )
  const selectedStackNode = $derived(
    STACK_NODES.find((item) => item.id === activeStackNodeId) ?? STACK_NODES[1],
  )

  const taskProgress = $derived(computeTaskProgress(gardenTasks))
  const trustState = $derived(resolveTrustState(trustApprovals))
  const possePreview = $derived(
    buildPossePreview(
      {
        x: posseX,
        facebook: posseFacebook,
        zalo: posseZalo,
        linkedin: posseLinkedin,
      },
      telemetry.origin,
    ),
  )

  const availableDemoLocales = $derived.by((): Locale[] => {
    const list: Locale[] = ["vi"]
    if (demoAvailableEn) list.push("en")
    if (demoAvailableZh) list.push("zh")
    return list
  })

  const fallbackResolution = $derived(resolveFallbackDemo(requestedLocale, availableDemoLocales, "vi"))

  const filteredCapabilities = $derived(
    filterCapabilities(CAPABILITIES, activeCategory, searchQuery, locale),
  )

  /** Stroke icons for the format tabs (the catalog's own `icon` field is kept for the Markdown export). */
  const FORMAT_ICONS: Record<string, IconName> = {
    article: "article",
    post: "post",
    quote: "quote",
    link: "link",
    image: "image",
    code: "code",
    video: "video",
  }

  const ui = $derived.by(() => {
    if (locale === "vi") {
      return {
        openCommand: "Mở bảng lệnh",
        askLink: "Hỏi anh.pw",
        machineSpec: "Xem bản Markdown (.md)",
        editPage: "Chỉnh sửa /features",
        telemetryFormats: "Định dạng gốc",
        telemetryPublished: "Mục đã xuất bản",
        telemetryGarden: "Ghi chú công khai",
        telemetryTopics: "Chủ đề",
        telemetryShelf: "Tủ sách Shelf",
        telemetryLocales: "Ngôn ngữ",
        telemetryRelease: "Phiên bản",
        actWorkbenchEyebrow: "01 · Bàn thí nghiệm kiến trúc",
        actWorkbenchTitle: "Chạm và thử từng phân hệ ngay tại đây",
        actWorkbenchAria: "Các phân hệ cốt lõi của anh.pw",
        formatPickerAria: "Chọn định dạng nội dung mẫu",
        visibilityPickerAria: "Chọn trạng thái hiển thị mẫu",
        maturityPickerAria: "Chọn mức độ trưởng thành ghi chú",
        protocolPickerAria: "Chọn giao thức phản hồi máy chủ",
        liveCountLabel: "đang xuất bản",
        lockedNotice: "Bài viết được niêm phong bằng Argon2id — ảnh OG tự động che tiêu đề.",
        scheduledNotice: "Tự động xuất bản vào 08:00 ngày mai qua middleware scheduler.",
        unlistedNotice: "Ẩn khỏi dòng tin công khai và công cụ tìm kiếm; chỉ mở bằng link trực tiếp.",
        gardenTasksLabel: "Danh sách tác vụ (nhấp để đánh dấu)",
        gardenLockLabel: "Khóa Space bằng mã PIN 4 chữ số",
        gardenLockedHint: "Space đã khóa — nội dung và ảnh R2 được ẩn cho tới khi nhập 4 số PIN.",
        gardenPromoteBtn: "Nâng cấp thành bản nháp bài viết",
        gardenPromotedBtn: "Đã tạo bản nháp CMS",
        gardenRefsTitle: "Liên kết tri thức hai chiều",
        gardenBacklinks: "backlinks",
        copySnippet: "Sao chép đoạn mẫu",
        copiedSnippet: "Đã sao chép",
        openLiveEndpoint: "Mở trực tiếp",
        posseTitle: "Đăng chéo POSSE kèm liên kết gốc",
        posseChannels: {
          x: "Đồng bộ lên X",
          facebook: "Đồng bộ Facebook Page",
          zalo: "Đồng bộ Zalo OA",
          linkedin: "Đồng bộ LinkedIn",
        },
        trustTitle: "Duyệt Telegram 1 chạm → Tin cậy tự động",
        trustApproveBtn: "Duyệt qua Telegram",
        trustResetBtn: "Đặt lại mô phỏng",
        trustTrusted: "Độc giả tin cậy · Bình luận mới tự động duyệt ngay",
        trustPending: "Chờ duyệt Telegram · Còn {n} lần nữa để mở khóa tự động duyệt",
        actLabEyebrow: "02 · Phòng thí nghiệm chi tiết vô hình",
        actLabTitle: "Những tinh chỉnh nhỏ tạo nên cảm giác mượt mà",
        tileKeyboardTitle: "Điều khiển bằng bàn phím",
        tileKeyboardDesc: "Chuyển mật độ cột 1/2/3/A, ẩn thanh bên bằng [ hoặc mở nhanh ⌘K không độ trễ.",
        tileColsAria: "Chọn số cột mô phỏng",
        tileSidebarBtn: "Bật/tắt thanh bên [",
        tileI18nTitle: "Động cơ đa ngữ VI · EN · ZH",
        tileI18nDesc: "Tự chọn bản dịch bản địa hoặc rơi về ngôn ngữ dự phòng đã cấu hình mà không gãy trang.",
        tileI18nAria: "Chọn ngôn ngữ người đọc",
        tileEnSwitch: "Có bản dịch Tiếng Anh (EN)",
        tileZhSwitch: "Có bản dịch Tiếng Trung (ZH)",
        tileResolved: "Kết quả hiển thị",
        tileThemeTitle: "Giao diện sáng/tối & Ảnh OG Resvg",
        tileThemeDesc: "Chuyển chủ đề bằng hiệu ứng View Transition tròn và xem ảnh OG PNG tạo động.",
        tileThemeBtn: "Chuyển chế độ giao diện",
        tileStackTitle: "Hạ tầng tự vận hành độc lập",
        tileStackDesc: "Nhấp từng tầng để xem vai trò và ranh giới bảo mật của hệ thống.",
        tileStackAria: "Chọn tầng hạ tầng anh.pw",
        actIndexEyebrow: "03 · Bản đồ năng lực toàn hệ thống",
        actIndexTitle: "Tra cứu nhanh mọi tính năng đã triển khai",
        searchLabel: "Lọc tính năng theo từ khóa hoặc giao thức",
        searchPlaceholder: "Ví dụ: markdown, telegram, pin, rag, shiki...",
        clearSearch: "Xóa bộ lọc",
        categoryAria: "Lọc tính năng theo nhóm",
        categories: {
          all: "Tất cả",
          publishing: "Xuất bản",
          garden: "Ghi chú",
          ai: "AI & Agent",
          community: "Cộng đồng & OS",
          infra: "Hạ tầng",
        },
        emptyFilter: "Không tìm thấy tính năng phù hợp với bộ lọc hiện tại.",
        resetFilters: "Đặt lại bộ lọc",
        tryLink: "Thử ngay →",
        backHome: "← Quay về dòng tin",
      }
    }
    if (locale === "zh") {
      return {
        openCommand: "打开命令面板",
        askLink: "询问 anh.pw",
        machineSpec: "查看 Markdown 版 (.md)",
        editPage: "编辑 /features",
        telemetryFormats: "原生形态",
        telemetryPublished: "已发布条目",
        telemetryGarden: "公开笔记",
        telemetryTopics: "主题标签",
        telemetryShelf: "书架条目",
        telemetryLocales: "界面语言",
        telemetryRelease: "当前版本",
        actWorkbenchEyebrow: "01 · 交互式架构工作台",
        actWorkbenchTitle: "亲手操作并感受核心子系统",
        actWorkbenchAria: "anh.pw 核心架构子系统",
        formatPickerAria: "选择内容形态示例",
        visibilityPickerAria: "选择内容可见性示例",
        maturityPickerAria: "选择笔记成熟度阶段",
        protocolPickerAria: "选择协议与内容协商模式",
        liveCountLabel: "篇已发布",
        lockedNotice: "由 Argon2id 密码封印——未解锁前连 OG 预览卡片也会隐藏标题。",
        scheduledNotice: "到达预定时间后由中间件自动发布，无需外部定时任务。",
        unlistedNotice: "仅通过直链访问，不进入公开动态与搜索索引。",
        gardenTasksLabel: "交互式任务清单（点击切换完成状态）",
        gardenLockLabel: "使用 4 位软 PIN 锁定 Space",
        gardenLockedHint: "Space 已锁定——输入 4 位 PIN 前笔记正文与 R2 媒体均处于隐藏状态。",
        gardenPromoteBtn: "一键升格为文章草稿",
        gardenPromotedBtn: "已生成 CMS 草稿",
        gardenRefsTitle: "双向知识引用",
        gardenBacklinks: "条反向链接",
        copySnippet: "复制示例代码",
        copiedSnippet: "已复制",
        openLiveEndpoint: "在线查看",
        posseTitle: "POSSE 多平台规范分发",
        posseChannels: {
          x: "同步至 X",
          facebook: "同步至 Facebook 主页",
          zalo: "同步至 Zalo OA",
          linkedin: "同步至 LinkedIn",
        },
        trustTitle: "Telegram 一键审核 → 自动信任",
        trustApproveBtn: "在 Telegram 批准",
        trustResetBtn: "重置演示",
        trustTrusted: "受信任读者 · 后续评论即时自动通过",
        trustPending: "等待 Telegram 审核 · 再通过 {n} 条即自动免审",
        actLabEyebrow: "02 · 看不见的工艺实验室",
        actLabTitle: "每一处细节都为顺手与速度而打磨",
        tileKeyboardTitle: "键盘优先工作区",
        tileKeyboardDesc: "使用 1/2/3/A 切换多列布局，按 [ 折叠侧边栏，或随时 ⌘K 呼出全局命令面板。",
        tileColsAria: "选择预览列数",
        tileSidebarBtn: "切换侧边栏 [",
        tileI18nTitle: "三语回退引擎 VI · EN · ZH",
        tileI18nDesc: "按访客语言优先匹配译本，缺失时无缝回退至预设语言，永不空白。",
        tileI18nAria: "选择访客语言",
        tileEnSwitch: "包含英文译本 (EN)",
        tileZhSwitch: "包含中文译本 (ZH)",
        tileResolved: "实际渲染语言",
        tileThemeTitle: "明暗主题切换与 Resvg 动态 OG",
        tileThemeDesc: "点击触发全站圆形 View Transition 换肤，并实时预览服务端生成的 OG 卡片。",
        tileThemeBtn: "切换站点主题",
        tileStackTitle: "独立自托管技术栈",
        tileStackDesc: "点击架构中的每一层，查看运行职责与安全边界。",
        tileStackAria: "选择 anh.pw 技术栈层级",
        actIndexEyebrow: "03 · 全系统能力图谱",
        actIndexTitle: "即时检索已上线的全部功能",
        searchLabel: "按关键词或协议筛选功能",
        searchPlaceholder: "搜索：markdown, telegram, pin, rag, shiki...",
        clearSearch: "清空搜索",
        categoryAria: "按类别筛选系统功能",
        categories: {
          all: "全部",
          publishing: "出版流",
          garden: "笔记花园",
          ai: "AI 与 Agent",
          community: "社区与 OS",
          infra: "基础设施",
        },
        emptyFilter: "没有找到匹配当前筛选条件的系统能力。",
        resetFilters: "重置筛选",
        tryLink: "立即体验 →",
        backHome: "← 返回动态",
      }
    }
    return {
      openCommand: "Open Command Palette",
      askLink: "Ask anh.pw",
      machineSpec: "Raw Markdown (.md)",
      editPage: "Edit /features",
      telemetryFormats: "Native Formats",
      telemetryPublished: "Published Entries",
      telemetryGarden: "Public Notes",
      telemetryTopics: "Topics",
      telemetryShelf: "Shelf Items",
      telemetryLocales: "Locales",
      telemetryRelease: "Release",
      actWorkbenchEyebrow: "01 · Interactive Architecture Workbench",
      actWorkbenchTitle: "Touch each subsystem instead of reading a flat list",
      actWorkbenchAria: "Core anh.pw architecture pillars",
      formatPickerAria: "Select sample content format",
      visibilityPickerAria: "Select sample visibility mode",
      maturityPickerAria: "Select note maturity stage",
      protocolPickerAria: "Select server protocol mode",
      liveCountLabel: "live entries",
      lockedNotice: "Sealed with Argon2id — even the dynamic OG image masks the title until unlocked.",
      scheduledNotice: "Auto-publishes cleanly at scheduledAt via request middleware.",
      unlistedNotice: "Reachable by direct link only; hidden from public feeds and search.",
      gardenTasksLabel: "Interactive checklist (click items to update progress)",
      gardenLockLabel: "Lock Space with 4-digit soft PIN",
      gardenLockedHint: "Space locked — memo body and R2 media stay masked until the 4-digit PIN is entered.",
      gardenPromoteBtn: "Promote note to article draft",
      gardenPromotedBtn: "Draft created in CMS",
      gardenRefsTitle: "Bidirectional Knowledge Links",
      gardenBacklinks: "backlinks",
      copySnippet: "Copy protocol snippet",
      copiedSnippet: "Copied snippet",
      openLiveEndpoint: "Open live",
      posseTitle: "POSSE Canonical Syndication",
      posseChannels: {
        x: "Syndicate to X",
        facebook: "Syndicate to Facebook",
        zalo: "Syndicate to Zalo OA",
        linkedin: "Syndicate to LinkedIn",
      },
      trustTitle: "Telegram 1-Tap Moderation → Auto-Trust",
      trustApproveBtn: "Approve in Telegram",
      trustResetBtn: "Reset trust demo",
      trustTrusted: "Trusted Reader · Future comments auto-approve instantly",
      trustPending: "Queued in Telegram · {n} more approval(s) to unlock auto-trust",
      actLabEyebrow: "02 · Invisible Details Craft Lab",
      actLabTitle: "Small engineering choices you can actually feel",
      tileKeyboardTitle: "Keyboard-First Workspace",
      tileKeyboardDesc: "Switch 1/2/3/A column modes, collapse the sidebar with [, or launch ⌘K with zero delay.",
      tileColsAria: "Select preview column layout",
      tileSidebarBtn: "Toggle sidebar [",
      tileI18nTitle: "Trilingual Engine (VI · EN · ZH)",
      tileI18nDesc: "Resolves native editions first, then falls back smoothly without dead pages.",
      tileI18nAria: "Select visitor locale",
      tileEnSwitch: "Include English edition (EN)",
      tileZhSwitch: "Include Chinese edition (ZH)",
      tileResolved: "Resolved output",
      tileThemeTitle: "Warm Studio Theme & Dynamic Resvg OG",
      tileThemeDesc: "Trigger the real circular View Transition theme flip and inspect the live PNG social card.",
      tileThemeBtn: "Toggle site theme",
      tileStackTitle: "Self-Hosted Sovereign Stack",
      tileStackDesc: "Select any layer in the pipeline to inspect its runtime role and security boundary.",
      tileStackAria: "Select infrastructure layer",
      actIndexEyebrow: "03 · Complete System Blueprint",
      actIndexTitle: "Search every shipped capability",
      searchLabel: "Filter capabilities by keyword or protocol",
      searchPlaceholder: "Try: markdown, telegram, pin, rag, shiki...",
      clearSearch: "Clear search",
      categoryAria: "Filter capabilities by layer",
      categories: {
        all: "All",
        publishing: "Publishing",
        garden: "Notes & Garden",
        ai: "AI & Agents",
        community: "Community & OS",
        infra: "Infrastructure",
      },
      emptyFilter: "No capabilities matched your current filter.",
      resetFilters: "Reset filters",
      tryLink: "Try it →",
      backHome: "← Back to the feed",
    }
  })

  function openCommandPalette() {
    window.dispatchEvent(new CustomEvent("anh:open-command-panel"))
  }

  function toggleGardenTask(id: string) {
    gardenTasks = gardenTasks.map((task) => (task.id === id ? { ...task, done: !task.done } : task))
  }

  async function copyProtocolSnippet() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(selectedProtocol.snippet)
      copiedProtocol = true
      setTimeout(() => {
        copiedProtocol = false
      }, 1600)
    } catch {
      copiedProtocol = false
    }
  }

  function handleThemeFlip(event: MouseEvent) {
    currentTheme = toggleTheme(event)
  }

  function resetBlueprintFilters() {
    rawCategory = "all"
    searchQuery = ""
  }

  onMount(() => {
    currentTheme = readTheme()
    const unmountAgent = mountUiSdkAgent()
    const onThemeChange = (event: Event) => {
      const next = (event as CustomEvent<Theme>).detail
      if (next === "light" || next === "dark") currentTheme = next
    }
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange)
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange)
      unmountAgent()
    }
  })
</script>

<div class="features-studio">
  <section class="hero" aria-labelledby="features-hero-title">
    <div class="hero__top hero-enter hero-enter--1">
      <p class="hero__eyebrow">{eyebrow}</p>
      <div class="hero__badges">
        <span class="spec-chip">v{telemetry.releaseVersion}</span>
        <span class="spec-chip">VI · EN · ZH</span>
        <span class="spec-chip">WebMCP</span>
        {#if isAdmin}
          <a href="/dash/pages/features/edit" class="spec-chip spec-chip--accent">{ui.editPage}</a>
        {/if}
      </div>
    </div>

    <h1 id="features-hero-title" class="hero__title hero-enter hero-enter--2">{title}</h1>
    <p class="hero__lede hero-enter hero-enter--3">{lede}</p>

    <div class="hero__actions hero-enter hero-enter--3">
      <Button class="studio-btn studio-btn--primary" onclick={openCommandPalette}>
        {ui.openCommand}
        <kbd class="btn-kbd">⌘K</kbd>
      </Button>
      <a href="/ask" class="studio-link">{ui.askLink} →</a>
      <a href="/features?format=md" class="studio-link studio-link--mono">{ui.machineSpec} ↗</a>
    </div>

    {#if customIntroHtml}
      <div class="prose hero__custom-prose">
        {@html customIntroHtml}
      </div>
    {/if}

    <dl class="telemetry-strip" aria-label="Live system telemetry">
      <div class="telemetry-cell">
        <dt>{ui.telemetryFormats}</dt>
        <dd>7</dd>
      </div>
      {#if telemetry.totalPublished > 0}
        <div class="telemetry-cell">
          <dt>{ui.telemetryPublished}</dt>
          <dd>{telemetry.totalPublished}</dd>
        </div>
      {/if}
      {#if telemetry.publicNotes > 0}
        <div class="telemetry-cell">
          <dt>{ui.telemetryGarden}</dt>
          <dd>{telemetry.publicNotes}</dd>
        </div>
      {/if}
      {#if telemetry.tagsCount > 0}
        <div class="telemetry-cell">
          <dt>{ui.telemetryTopics}</dt>
          <dd>{telemetry.tagsCount}</dd>
        </div>
      {/if}
      {#if telemetry.shelfCount > 0}
        <div class="telemetry-cell">
          <dt>{ui.telemetryShelf}</dt>
          <dd>{telemetry.shelfCount}</dd>
        </div>
      {/if}
      <div class="telemetry-cell">
        <dt>{ui.telemetryLocales}</dt>
        <dd>3</dd>
      </div>
      <div class="telemetry-cell">
        <dt>{ui.telemetryRelease}</dt>
        <dd class="telemetry-cell__mono">v{telemetry.releaseVersion}</dd>
      </div>
    </dl>
  </section>

  <section class="act" aria-labelledby="workbench-heading">
    <header class="act__header">
      <p class="act__eyebrow">{ui.actWorkbenchEyebrow}</p>
      <h2 id="workbench-heading" class="act__title">{ui.actWorkbenchTitle}</h2>
    </header>

    <Tabs bind:value={rawPillar} hiddenUntilFound class="workbench-tabs">
      <TabsList aria-label={ui.actWorkbenchAria} class="workbench-tablist">
        {#each PILLARS as pillar (pillar.id)}
          <TabsTab value={pillar.id} class="workbench-tab">
            <span class="workbench-tab__idx" aria-hidden="true">{pillar.index}</span>
            <span>{pickText(pillar.label, locale)}</span>
          </TabsTab>
        {/each}
        <TabsIndicator followHover class="workbench-indicator" />
      </TabsList>

      {#each PILLARS as pillar (pillar.id)}
        <TabsPanel value={pillar.id} class="workbench-panel">
          <div class="workbench-stage">
            <div class="workbench-narrative">
              <span class="pillar-tag">{pillar.index} · {pickText(pillar.label, locale)}</span>
              <h3 class="workbench-narrative__title">{pickText(pillar.headline, locale)}</h3>
              <p class="workbench-narrative__body">{pickText(pillar.narrative, locale)}</p>

              <ul class="signal-list">
                {#each pillar.highlights as highlight, idx (idx)}
                  <li>
                    <span class="signal-dot" aria-hidden="true"></span>
                    <span>{pickText(highlight, locale)}</span>
                  </li>
                {/each}
              </ul>

              <div class="workbench-narrative__footer">
                <a href={pillar.tryHref} class="studio-link studio-link--accent">
                  {pickText(pillar.tryLabel, locale)} →
                </a>
              </div>
            </div>

            <div class="workbench-sim">
              {#if pillar.id === "stream"}
                <div class="sim-controls-stack">
                  <SegmentedControl
                    aria-label={ui.formatPickerAria}
                    bind:value={rawFormat}
                    class="seg-strip"
                  >
                    <SegmentedControlIndicator class="seg-indicator" />
                    {#each FORMAT_DEMOS as fmt (fmt.id)}
                      <SegmentedControlItem value={fmt.id} class="seg-item">
                        <SiteIcon name={FORMAT_ICONS[fmt.id] ?? "article"} size={15} />
                        <span>{pickText(fmt.label, locale)}</span>
                      </SegmentedControlItem>
                    {/each}
                  </SegmentedControl>

                  <SegmentedControl
                    aria-label={ui.visibilityPickerAria}
                    bind:value={rawVisibility}
                    class="seg-strip seg-strip--compact"
                  >
                    <SegmentedControlIndicator class="seg-indicator" />
                    {#each VISIBILITY_DEMOS as vis (vis.id)}
                      <SegmentedControlItem value={vis.id} class="seg-item seg-item--compact">
                        {pickText(vis.label, locale)}
                      </SegmentedControlItem>
                    {/each}
                  </SegmentedControl>
                </div>

                <article
                  class="preview-card"
                  data-accent={selectedFormat.accent}
                  data-visibility={selectedVisibility.id}
                >
                  <div class="preview-card__top">
                    <span class="format-badge" data-accent={selectedFormat.accent}>
                      <SiteIcon name={FORMAT_ICONS[selectedFormat.id] ?? "article"} size={15} />
                      {pickText(selectedFormat.label, locale)}
                    </span>
                    <div class="preview-card__badges">
                      <span class="mono-pill">{selectedVisibility.badge}</span>
                      {#if telemetry.byType[selectedFormat.id] > 0}
                        <span class="mono-pill mono-pill--muted">
                          {telemetry.byType[selectedFormat.id]} {ui.liveCountLabel}
                        </span>
                      {/if}
                    </div>
                  </div>

                  {#if selectedVisibility.id === "protected"}
                    <div class="lock-gate">
                      <span class="lock-gate__icon"><SiteIcon name="lock" size={18} /></span>
                      <p class="lock-gate__text">{ui.lockedNotice}</p>
                    </div>
                  {:else}
                    <h4 class="preview-card__title">{pickText(selectedFormat.sampleTitle, locale)}</h4>
                    <p
                      class="preview-card__body"
                      class:preview-card__body--quote={selectedFormat.id === "quote"}
                    >
                      {pickText(selectedFormat.sampleBody, locale)}
                    </p>
                    {#if selectedFormat.sampleExtra}
                      <pre class="mini-code"><code>{selectedFormat.sampleExtra}</code></pre>
                    {/if}
                  {/if}

                  {#if selectedVisibility.id === "scheduled"}
                    <p class="vis-banner">{ui.scheduledNotice}</p>
                  {:else if selectedVisibility.id === "unlisted"}
                    <p class="vis-banner">{ui.unlistedNotice}</p>
                  {/if}

                  <footer class="preview-card__foot">
                    <span class="mono-meta">{selectedFormat.sampleMeta}</span>
                    <a href={selectedFormat.route} class="preview-card__route">
                      {selectedFormat.route} →
                    </a>
                  </footer>
                </article>
                <p class="sim-caption">{pickText(selectedFormat.tagline, locale)}</p>
              {:else if pillar.id === "garden"}
                <div class="sim-controls-row">
                  <SegmentedControl
                    aria-label={ui.maturityPickerAria}
                    bind:value={rawMaturity}
                    class="seg-strip"
                  >
                    <SegmentedControlIndicator class="seg-indicator" />
                    <SegmentedControlItem value="seedling" class="seg-item">Seedling</SegmentedControlItem>
                    <SegmentedControlItem value="budding" class="seg-item">Budding</SegmentedControlItem>
                    <SegmentedControlItem value="evergreen" class="seg-item">Evergreen</SegmentedControlItem>
                  </SegmentedControl>

                  <label class="switch-row">
                    <Switch bind:checked={spaceLocked} class="studio-switch">
                      <SwitchThumb class="studio-switch__thumb" />
                    </Switch>
                    <span>{ui.gardenLockLabel}</span>
                  </label>
                </div>

                <div class="garden-card" data-locked={spaceLocked ? "true" : undefined}>
                  <div class="garden-card__head">
                    <span class="mono-pill">
                      {activeMaturity === "seedling"
                        ? "SEEDLING"
                        : activeMaturity === "budding"
                          ? "BUDDING"
                          : "EVERGREEN"}
                    </span>
                    <span class="mono-meta">
                      {taskProgress.completed}/{taskProgress.total} ({taskProgress.percent}%)
                    </span>
                  </div>

                  {#if spaceLocked}
                    <div class="pin-overlay">
                      <div class="pin-dots" aria-hidden="true">
                        <span>•</span><span>•</span><span>•</span><span>•</span>
                      </div>
                      <p class="pin-overlay__hint">{ui.gardenLockedHint}</p>
                    </div>
                  {:else}
                    <div
                      class="seg-progress"
                      role="progressbar"
                      aria-label={ui.gardenTasksLabel}
                      aria-valuenow={taskProgress.completed}
                      aria-valuemin={0}
                      aria-valuemax={taskProgress.total}
                    >
                      {#each gardenTasks as task (task.id)}
                        <span class="seg-progress__bar" data-done={task.done ? "true" : undefined}></span>
                      {/each}
                    </div>

                    <ul class="task-sim-list">
                      {#each gardenTasks as task (task.id)}
                        <li>
                          <button
                            type="button"
                            class="task-sim-item"
                            data-done={task.done ? "true" : undefined}
                            aria-pressed={task.done}
                            onclick={() => toggleGardenTask(task.id)}
                          >
                            <span class="task-sim-check" aria-hidden="true">
                              {task.done ? "✓" : ""}
                            </span>
                            <span>{pickText(task.label, locale)}</span>
                          </button>
                        </li>
                      {/each}
                    </ul>

                    <div class="refs-panel">
                      <span class="refs-panel__label">{ui.gardenRefsTitle}</span>
                      <div class="refs-chips">
                        {#each GARDEN_REFS as ref (ref.id)}
                          <button
                            type="button"
                            class="ref-chip"
                            data-active={activeRefId === ref.id ? "true" : undefined}
                            onclick={() => (activeRefId = ref.id)}
                          >
                            [[{pickText(ref.title, locale)}]]
                          </button>
                        {/each}
                      </div>
                      {#if selectedRef}
                        <div class="ref-preview">
                          <div class="ref-preview__head">
                            <span class="mono-pill">{selectedRef.kind.toUpperCase()}</span>
                            <span class="mono-meta">
                              {selectedRef.backlinks} {ui.gardenBacklinks}
                            </span>
                          </div>
                          <p class="ref-preview__excerpt">{pickText(selectedRef.excerpt, locale)}</p>
                        </div>
                      {/if}
                    </div>

                    <div class="garden-card__foot">
                      <Button
                        class="studio-btn studio-btn--subtle"
                        onclick={() => (promotedDraft = !promotedDraft)}
                      >
                        {promotedDraft ? ui.gardenPromotedBtn : ui.gardenPromoteBtn}
                      </Button>
                      {#if promotedDraft}
                        <span class="mono-pill mono-pill--success">DRAFT · /dash/posts/new</span>
                      {/if}
                    </div>
                  {/if}
                </div>
              {:else if pillar.id === "agents"}
                <SegmentedControl
                  aria-label={ui.protocolPickerAria}
                  bind:value={rawProtocol}
                  class="seg-strip"
                >
                  <SegmentedControlIndicator class="seg-indicator" />
                  {#each PROTOCOL_DEMOS as proto (proto.id)}
                    <SegmentedControlItem value={proto.id} class="seg-item">
                      {pickText(proto.label, locale)}
                    </SegmentedControlItem>
                  {/each}
                </SegmentedControl>

                <div class="protocol-console">
                  <div class="protocol-console__bar">
                    <span class="http-method" data-method={selectedProtocol.method}>
                      {selectedProtocol.method}
                    </span>
                    <code class="http-path">{selectedProtocol.endpoint}</code>
                    <span class="http-header">{selectedProtocol.acceptHeader}</span>
                  </div>

                  <pre class="protocol-console__code"><code>{selectedProtocol.snippet}</code></pre>

                  <div class="protocol-console__foot">
                    <span class="mono-meta">{selectedProtocol.responseType}</span>
                    <div class="protocol-console__actions">
                      <Button class="studio-btn studio-btn--subtle" onclick={copyProtocolSnippet}>
                        {copiedProtocol ? ui.copiedSnippet : ui.copySnippet}
                      </Button>
                      {#if selectedProtocol.liveHref}
                        <a href={selectedProtocol.liveHref} class="studio-link studio-link--mono">
                          {ui.openLiveEndpoint} ↗
                        </a>
                      {/if}
                    </div>
                  </div>
                </div>
                <p class="sim-caption">{pickText(selectedProtocol.summary, locale)}</p>
              {:else}
                <div class="os-workbench">
                  <div class="os-box">
                    <div class="os-box__head">
                      <span class="os-box__title">{ui.posseTitle}</span>
                      <span class="mono-meta">{possePreview.activeChannels.length}/4</span>
                    </div>

                    <div class="posse-switches">
                      <label class="switch-row">
                        <Switch bind:checked={posseX} class="studio-switch">
                          <SwitchThumb class="studio-switch__thumb" />
                        </Switch>
                        <span>{ui.posseChannels.x}</span>
                      </label>
                      <label class="switch-row">
                        <Switch bind:checked={posseFacebook} class="studio-switch">
                          <SwitchThumb class="studio-switch__thumb" />
                        </Switch>
                        <span>{ui.posseChannels.facebook}</span>
                      </label>
                      <label class="switch-row">
                        <Switch bind:checked={posseZalo} class="studio-switch">
                          <SwitchThumb class="studio-switch__thumb" />
                        </Switch>
                        <span>{ui.posseChannels.zalo}</span>
                      </label>
                      <label class="switch-row">
                        <Switch bind:checked={posseLinkedin} class="studio-switch">
                          <SwitchThumb class="studio-switch__thumb" />
                        </Switch>
                        <span>{ui.posseChannels.linkedin}</span>
                      </label>
                    </div>

                    <div class="posse-payload">
                      <div class="posse-targets">
                        {#if possePreview.activeChannels.length === 0}
                          <span class="mono-pill">CANONICAL ONLY</span>
                        {:else}
                          {#each possePreview.activeChannels as ch (ch)}
                            <span class="mono-pill mono-pill--accent">{ch.toUpperCase()}</span>
                          {/each}
                        {/if}
                      </div>
                      <p class="posse-payload__text">{possePreview.payloadText}</p>
                    </div>
                  </div>

                  <div class="os-box">
                    <div class="os-box__head">
                      <span class="os-box__title">{ui.trustTitle}</span>
                      <span
                        class="mono-pill"
                        class:mono-pill--success={trustState.isTrusted}
                      >
                        {trustState.approvedCount}/{trustState.threshold}
                      </span>
                    </div>

                    <div class="trust-meter" aria-hidden="true">
                      {#each [1, 2, 3] as step (step)}
                        <span
                          class="trust-meter__seg"
                          data-filled={trustState.approvedCount >= step ? "true" : undefined}
                        ></span>
                      {/each}
                    </div>

                    <p class="trust-status" data-trusted={trustState.isTrusted ? "true" : undefined}>
                      {trustState.isTrusted
                        ? ui.trustTrusted
                        : ui.trustPending.replace("{n}", String(trustState.remaining))}
                    </p>

                    <div class="trust-actions">
                      <Button
                        class="studio-btn studio-btn--primary"
                        disabled={trustState.isTrusted}
                        onclick={() => (trustApprovals = Math.min(3, trustApprovals + 1))}
                      >
                        {ui.trustApproveBtn}
                      </Button>
                      <Button
                        class="studio-btn studio-btn--subtle"
                        onclick={() => (trustApprovals = 0)}
                      >
                        {ui.trustResetBtn}
                      </Button>
                    </div>
                  </div>
                </div>
              {/if}
            </div>
          </div>
        </TabsPanel>
      {/each}
    </Tabs>
  </section>

  <section class="act" aria-labelledby="lab-heading">
    <header class="act__header">
      <p class="act__eyebrow">{ui.actLabEyebrow}</p>
      <h2 id="lab-heading" class="act__title">{ui.actLabTitle}</h2>
    </header>

    <div class="bento-lab">
      <article class="bento-tile bento-tile--wide">
        <div class="bento-tile__head">
          <h3>{ui.tileKeyboardTitle}</h3>
          <span class="mono-pill">ZERO-LAG UI</span>
        </div>
        <p class="bento-tile__desc">{ui.tileKeyboardDesc}</p>

        <div class="kbd-lab">
          <div class="kbd-lab__controls">
            <SegmentedControl
              aria-label={ui.tileColsAria}
              bind:value={rawDemoCols}
              class="seg-strip seg-strip--compact"
            >
              <SegmentedControlIndicator class="seg-indicator" />
              <SegmentedControlItem value="1" class="seg-item seg-item--compact">1 col</SegmentedControlItem>
              <SegmentedControlItem value="2" class="seg-item seg-item--compact">2 cols</SegmentedControlItem>
              <SegmentedControlItem value="3" class="seg-item seg-item--compact">3 cols</SegmentedControlItem>
              <SegmentedControlItem value="A" class="seg-item seg-item--compact">Auto</SegmentedControlItem>
            </SegmentedControl>

            <Button
              class="studio-btn studio-btn--subtle"
              onclick={() => (demoSidebarOpen = !demoSidebarOpen)}
            >
              {ui.tileSidebarBtn}
            </Button>
          </div>

          <div class="wireframe-desk" data-sidebar={demoSidebarOpen ? "open" : "closed"}>
            {#if demoSidebarOpen}
              <div class="wireframe-desk__side" aria-hidden="true">
                <span></span><span></span><span></span>
              </div>
            {/if}
            <div class="wireframe-desk__grid" data-cols={activeDemoCols} aria-hidden="true">
              <div></div><div></div><div></div><div></div><div></div><div></div>
            </div>
          </div>
        </div>
      </article>

      <article class="bento-tile">
        <div class="bento-tile__head">
          <h3>{ui.tileI18nTitle}</h3>
          <span class="mono-pill">HREFLANG</span>
        </div>
        <p class="bento-tile__desc">{ui.tileI18nDesc}</p>

        <div class="i18n-sim">
          <SegmentedControl
            aria-label={ui.tileI18nAria}
            bind:value={rawRequestedLocale}
            class="seg-strip seg-strip--compact"
          >
            <SegmentedControlIndicator class="seg-indicator" />
            <SegmentedControlItem value="vi" class="seg-item seg-item--compact">VI</SegmentedControlItem>
            <SegmentedControlItem value="en" class="seg-item seg-item--compact">EN</SegmentedControlItem>
            <SegmentedControlItem value="zh" class="seg-item seg-item--compact">ZH</SegmentedControlItem>
          </SegmentedControl>

          <div class="i18n-sim__switches">
            <label class="switch-row">
              <Switch bind:checked={demoAvailableEn} class="studio-switch">
                <SwitchThumb class="studio-switch__thumb" />
              </Switch>
              <span>{ui.tileEnSwitch}</span>
            </label>
            <label class="switch-row">
              <Switch bind:checked={demoAvailableZh} class="studio-switch">
                <SwitchThumb class="studio-switch__thumb" />
              </Switch>
              <span>{ui.tileZhSwitch}</span>
            </label>
          </div>

          <div class="i18n-result">
            <span class="mono-meta">{ui.tileResolved}</span>
            <strong>{fallbackResolution.resolvedLocale.toUpperCase()}</strong>
            <span class="mono-pill mono-pill--accent">{fallbackResolution.strategy}</span>
          </div>
        </div>
      </article>

      <article class="bento-tile">
        <div class="bento-tile__head">
          <h3>{ui.tileThemeTitle}</h3>
          <span class="mono-pill">{currentTheme.toUpperCase()}</span>
        </div>
        <p class="bento-tile__desc">{ui.tileThemeDesc}</p>

        <div class="og-preview-box">
          <img
            src={`/og/features.png?lang=${locale}`}
            alt={title}
            width="1200"
            height="630"
            loading="lazy"
            class="og-preview-img"
          />
        </div>

        <Button class="studio-btn studio-btn--subtle" onclick={handleThemeFlip}>
          {ui.tileThemeBtn}
        </Button>
      </article>

      <article class="bento-tile bento-tile--wide">
        <div class="bento-tile__head">
          <h3>{ui.tileStackTitle}</h3>
          <span class="mono-pill">SELF-HOSTED</span>
        </div>
        <p class="bento-tile__desc">{ui.tileStackDesc}</p>

        <SegmentedControl
          aria-label={ui.tileStackAria}
          bind:value={rawStackNode}
          class="seg-strip stack-strip"
        >
          <SegmentedControlIndicator class="seg-indicator" />
          {#each STACK_NODES as node (node.id)}
            <SegmentedControlItem value={node.id} class="seg-item seg-item--compact">
              {node.title}
            </SegmentedControlItem>
          {/each}
        </SegmentedControl>

        <div class="stack-detail">
          <div class="stack-detail__top">
            <span class="mono-pill mono-pill--accent">{selectedStackNode.layer}</span>
            <span class="mono-meta">{selectedStackNode.tech}</span>
          </div>
          <p class="stack-detail__role">{pickText(selectedStackNode.role, locale)}</p>
          <p class="stack-detail__boundary">{pickText(selectedStackNode.boundary, locale)}</p>
        </div>
      </article>
    </div>
  </section>

  <section class="act" aria-labelledby="blueprint-heading">
    <header class="act__header">
      <p class="act__eyebrow">{ui.actIndexEyebrow}</p>
      <h2 id="blueprint-heading" class="act__title">{ui.actIndexTitle}</h2>
    </header>

    <div class="blueprint-toolbar">
      <Field class="blueprint-search">
        <FieldLabel class="sr-only">{ui.searchLabel}</FieldLabel>
        <InputGroup class="studio-input-group">
          <Input
            bind:value={searchQuery}
            type="search"
            placeholder={ui.searchPlaceholder}
            autocomplete="off"
            class="studio-input"
          />
          <InputClear aria-label={ui.clearSearch} class="studio-input-clear" />
        </InputGroup>
      </Field>

      <SegmentedControl
        aria-label={ui.categoryAria}
        bind:value={rawCategory}
        class="seg-strip seg-strip--compact"
      >
        <SegmentedControlIndicator class="seg-indicator" />
        <SegmentedControlItem value="all" class="seg-item seg-item--compact">
          {ui.categories.all}
        </SegmentedControlItem>
        <SegmentedControlItem value="publishing" class="seg-item seg-item--compact">
          {ui.categories.publishing}
        </SegmentedControlItem>
        <SegmentedControlItem value="garden" class="seg-item seg-item--compact">
          {ui.categories.garden}
        </SegmentedControlItem>
        <SegmentedControlItem value="ai" class="seg-item seg-item--compact">
          {ui.categories.ai}
        </SegmentedControlItem>
        <SegmentedControlItem value="community" class="seg-item seg-item--compact">
          {ui.categories.community}
        </SegmentedControlItem>
        <SegmentedControlItem value="infra" class="seg-item seg-item--compact">
          {ui.categories.infra}
        </SegmentedControlItem>
      </SegmentedControl>
    </div>

    {#if filteredCapabilities.length === 0}
      <div class="blueprint-empty">
        <p>{ui.emptyFilter}</p>
        <Button class="studio-btn studio-btn--subtle" onclick={resetBlueprintFilters}>
          {ui.resetFilters}
        </Button>
      </div>
    {:else}
      <div class="blueprint-grid">
        {#each filteredCapabilities as item (item.id)}
          <article class="cap-card">
            <h3 class="cap-card__title">
              {pickText(item.title, locale)}
              <span class="mono-pill cap-card__badge" data-category={item.category}>
                {ui.categories[item.category]}
              </span>
            </h3>
            <p class="cap-card__summary">{pickText(item.summary, locale)}</p>
            <footer class="cap-card__foot">
              <code class="cap-card__spec">{item.spec}</code>
              {#if item.href}
                <a href={item.href} class="cap-card__link">{ui.tryLink}</a>
              {/if}
            </footer>
          </article>
        {/each}
      </div>
    {/if}

    <p class="page-footer-link"><a href="/">{ui.backHome}</a></p>
  </section>
</div>

<style>
  .features-studio {
    display: flex;
    flex-direction: column;
    gap: 56px;
    padding-bottom: 32px;
  }

  .hero {
    display: flex;
    flex-direction: column;
    gap: 18px;
    padding-top: 8px;
  }

  .hero__top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .hero__eyebrow,
  .act__eyebrow {
    margin: 0;
    color: var(--color-tertiary);
    font-size: var(--font-size-label);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .hero__badges {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .spec-chip {
    display: inline-flex;
    align-items: center;
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.72rem;
    font-weight: 600;
    text-decoration: none;
  }

  .spec-chip--accent {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  .hero__title {
    margin: 0;
    max-width: 18ch;
    font-size: clamp(2rem, 4.4vw, 3.2rem);
    line-height: 1.08;
    letter-spacing: var(--letter-spacing-display);
    color: var(--color-primary);
    text-wrap: balance;
  }

  .hero__lede {
    margin: 0;
    max-width: 64ch;
    font-size: 1.04rem;
    line-height: 1.65;
    color: var(--color-secondary);
    text-wrap: pretty;
  }

  .hero__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    padding-top: 4px;
  }

  .hero__custom-prose {
    padding: 18px 20px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .telemetry-strip {
    margin: 12px 0 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(128px, 1fr));
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    overflow: hidden;
  }

  .telemetry-cell {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 14px 16px;
    border-right: 1px solid var(--color-border);
    border-bottom: 1px solid var(--color-border);
  }

  .telemetry-cell dt {
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .telemetry-cell dd {
    margin: 0;
    font-size: 1.3rem;
    font-weight: 700;
    line-height: 1.2;
    color: var(--color-primary);
    font-variant-numeric: tabular-nums;
  }

  .telemetry-cell__mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 1rem !important;
    color: var(--color-tertiary) !important;
  }

  .act {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .act__header {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .act__title {
    margin: 0;
    font-size: clamp(1.35rem, 2.4vw, 1.85rem);
    line-height: 1.2;
    letter-spacing: var(--letter-spacing-heading);
    color: var(--color-primary);
    text-wrap: balance;
  }

  /* ui-sdk Tabs & SegmentedControl overrides stay scoped under .features-studio */
  .features-studio :global([data-slot="tabs"].workbench-tabs) {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .features-studio :global([data-slot="tabs-list"].workbench-tablist) {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    isolation: isolate;
  }

  .features-studio :global([data-slot="tabs-tab"].workbench-tab) {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: auto;
    padding: 9px 14px;
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
    transition: color 160ms var(--ease-out);
  }

  .features-studio :global([data-slot="tabs-tab"].workbench-tab[data-selected]) {
    color: var(--color-primary);
  }

  .features-studio :global([data-slot="tabs-indicator"].workbench-indicator) {
    position: absolute;
    z-index: 0;
    top: var(--active-tab-top);
    left: var(--active-tab-left);
    width: var(--active-tab-width);
    height: var(--active-tab-height);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    border: 1px solid var(--color-border-strong);
    box-shadow: var(--shadow-card);
    pointer-events: none;
    transition-property: top, left, width, height;
    transition-duration: 200ms;
    transition-timing-function: var(--ease-out);
  }

  .features-studio :global([data-slot="tabs-indicator"].workbench-indicator:not([data-visible])) {
    opacity: 0;
  }

  .features-studio :global([data-slot="tabs-indicator"].workbench-indicator[data-activation-direction="none"]) {
    transition: none;
  }

  .workbench-tab__idx {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.72rem;
    color: var(--color-tertiary);
  }

  .features-studio :global([data-slot="tabs-panel"].workbench-panel) {
    padding: 0;
    border: none;
    background: transparent;
  }

  .workbench-stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
    gap: 20px;
    padding: 24px;
    border-radius: var(--radius-xl);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    container-type: inline-size;
  }

  .workbench-narrative {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .pillar-tag {
    align-self: flex-start;
    padding: 3px 9px;
    border-radius: 999px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.72rem;
    font-weight: 700;
  }

  .workbench-narrative__title {
    margin: 0;
    font-size: 1.35rem;
    line-height: 1.25;
    letter-spacing: -0.02em;
    color: var(--color-primary);
    text-wrap: balance;
  }

  .workbench-narrative__body {
    margin: 0;
    font-size: 0.92rem;
    line-height: 1.65;
    color: var(--color-secondary);
    text-wrap: pretty;
  }

  .signal-list {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .signal-list li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--color-primary);
  }

  .signal-dot {
    width: 6px;
    height: 6px;
    margin-top: 7px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--color-tertiary);
  }

  .workbench-narrative__footer {
    margin-top: auto;
    padding-top: 8px;
  }

  .workbench-sim {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    min-width: 0;
  }

  .sim-controls-stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sim-controls-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .features-studio :global([data-slot="segmented-control"].seg-strip) {
    position: relative;
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    isolation: isolate;
    max-width: 100%;
  }

  .features-studio :global([data-slot="segmented-control-item"].seg-item) {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: auto;
    padding: 6px 10px;
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    transition: color 150ms var(--ease-out);
  }

  .features-studio :global([data-slot="segmented-control-item"].seg-item--compact) {
    padding: 5px 9px;
    font-size: 0.76rem;
  }

  .features-studio :global([data-slot="segmented-control-item"].seg-item[data-checked]) {
    color: var(--color-primary);
  }

  .features-studio :global([data-slot="segmented-control-indicator"].seg-indicator) {
    position: absolute;
    z-index: 0;
    top: var(--segmented-control-indicator-top);
    left: var(--segmented-control-indicator-left);
    width: var(--segmented-control-indicator-width);
    height: var(--segmented-control-indicator-height);
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    border: 1px solid var(--color-border-strong);
    box-shadow: var(--shadow-card);
    pointer-events: none;
    transition-property: top, left, width, height;
    transition-duration: 180ms;
    transition-timing-function: var(--ease-out);
  }

  .features-studio :global([data-slot="segmented-control-indicator"].seg-indicator:not([data-visible])) {
    opacity: 0;
  }

  .features-studio :global([data-slot="segmented-control-indicator"].seg-indicator[data-activation-direction="none"]) {
    transition: none;
  }

  .preview-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .preview-card__top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .preview-card__badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .format-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 10px;
    border-radius: 999px;
    font-size: 0.76rem;
    font-weight: 700;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .format-badge[data-accent="cobalt"] {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }
  .format-badge[data-accent="emerald"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }
  .format-badge[data-accent="amber"] {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }
  .format-badge[data-accent="violet"] {
    background: var(--color-accent-violet-soft);
    color: var(--color-accent-violet);
  }
  .format-badge[data-accent="rose"] {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }
  .format-badge[data-accent="teal"] {
    background: var(--color-accent-teal-soft);
    color: var(--color-accent-teal);
  }

  .preview-card__title {
    margin: 0;
    font-size: 1.05rem;
    line-height: 1.35;
    color: var(--color-primary);
  }

  .preview-card__body {
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.55;
    color: var(--color-secondary);
  }

  .preview-card__body--quote {
    font-family: var(--font-family-serif);
    font-size: 1rem;
    font-style: italic;
    color: var(--color-primary);
  }

  .mini-code {
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    font-size: 0.76rem;
    line-height: 1.5;
    overflow-x: auto;
    color: var(--color-primary);
  }

  .lock-gate {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px;
    border-radius: var(--radius-md);
    border: 1px dashed var(--color-border-strong);
    background: var(--color-surface-subtle);
  }

  .lock-gate__icon {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    border-radius: 50%;
    background: var(--color-surface-active);
    color: var(--color-primary);
  }

  .lock-gate__text,
  .vis-banner {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .vis-banner {
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    background: var(--color-accent-amber-soft);
    color: var(--color-primary);
  }

  .preview-card__foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--color-border);
  }

  .preview-card__route {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--color-tertiary);
    text-decoration: none;
  }

  .sim-caption {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .mono-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .mono-pill--muted {
    background: transparent;
  }

  .mono-pill--accent {
    border-color: color-mix(in oklab, var(--color-tertiary) 40%, transparent);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .mono-pill--success {
    border-color: color-mix(in oklab, var(--color-accent-emerald) 40%, transparent);
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .mono-meta {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.74rem;
    color: var(--color-secondary);
    font-variant-numeric: tabular-nums;
  }

  .switch-row {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.8rem;
    font-weight: 500;
    color: var(--color-primary);
    cursor: pointer;
  }

  .features-studio :global([data-slot="switch"].studio-switch) {
    width: 34px;
    height: 20px;
    padding: 2px;
    border-radius: 999px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface-active);
    transition:
      background-color 160ms var(--ease-out),
      border-color 160ms var(--ease-out);
  }

  .features-studio :global([data-slot="switch"].studio-switch[data-checked]) {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
  }

  .features-studio :global([data-slot="switch-thumb"].studio-switch__thumb) {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--color-surface);
    transition: transform 160ms var(--ease-out);
  }

  .garden-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .garden-card__head,
  .garden-card__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .pin-overlay {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 28px 16px;
    text-align: center;
    border-radius: var(--radius-md);
    border: 1px dashed var(--color-border-strong);
    background: var(--color-surface-subtle);
  }

  .pin-dots {
    display: flex;
    gap: 10px;
  }

  .pin-dots span {
    display: grid;
    place-items: center;
    width: 36px;
    height: 42px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    font-size: 1.2rem;
    color: var(--color-tertiary);
  }

  .pin-overlay__hint {
    margin: 0;
    max-width: 38ch;
    font-size: 0.82rem;
    color: var(--color-secondary);
  }

  .seg-progress {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .seg-progress__bar {
    height: 6px;
    border-radius: 999px;
    background: var(--color-surface-active);
    transition: background-color 180ms var(--ease-out);
  }

  .seg-progress__bar[data-done="true"] {
    background: var(--color-accent-emerald);
  }

  .task-sim-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .task-sim-item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-size: 0.82rem;
    text-align: left;
    cursor: pointer;
    transition:
      border-color 150ms ease,
      transform 140ms var(--ease-out);
  }

  .task-sim-item:active {
    transform: scale(0.985);
  }

  .task-sim-item[data-done="true"] {
    color: var(--color-secondary);
    text-decoration: line-through;
  }

  .task-sim-check {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    border-radius: 4px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-on-primary);
    font-size: 0.72rem;
    font-weight: 700;
  }

  .task-sim-item[data-done="true"] .task-sim-check {
    background: var(--color-accent-emerald);
    border-color: var(--color-accent-emerald);
  }

  .refs-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--color-border);
  }

  .refs-panel__label {
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .refs-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .ref-chip {
    padding: 4px 9px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.74rem;
    cursor: pointer;
    transition:
      border-color 150ms ease,
      background-color 150ms ease,
      color 150ms ease;
  }

  .ref-chip[data-active="true"] {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .ref-preview {
    padding: 10px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ref-preview__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .ref-preview__excerpt {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .protocol-console {
    display: flex;
    flex-direction: column;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    overflow: hidden;
  }

  .protocol-console__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.74rem;
  }

  .http-method {
    padding: 2px 6px;
    border-radius: 4px;
    font-weight: 700;
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .http-method[data-method="POST"] {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }

  .http-path {
    font-weight: 600;
    color: var(--color-primary);
  }

  .http-header {
    margin-left: auto;
    color: var(--color-secondary);
  }

  .protocol-console__code {
    margin: 0;
    padding: 14px;
    font-size: 0.76rem;
    line-height: 1.55;
    overflow-x: auto;
    color: var(--color-primary);
    background: var(--color-surface);
  }

  .protocol-console__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    border-top: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
  }

  .protocol-console__actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .os-workbench {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .os-box {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .os-box__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .os-box__title {
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .posse-switches {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 12px;
  }

  .posse-payload {
    padding: 10px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .posse-targets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .posse-payload__text {
    margin: 0;
    font-size: 0.78rem;
    line-height: 1.5;
    white-space: pre-line;
    color: var(--color-secondary);
  }

  .trust-meter {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .trust-meter__seg {
    height: 7px;
    border-radius: 999px;
    background: var(--color-surface-active);
    transition: background-color 180ms var(--ease-out);
  }

  .trust-meter__seg[data-filled="true"] {
    background: var(--color-accent-emerald);
  }

  .trust-status {
    margin: 0;
    font-size: 0.82rem;
    color: var(--color-secondary);
  }

  .trust-status[data-trusted="true"] {
    color: var(--color-accent-emerald);
    font-weight: 600;
  }

  .trust-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .bento-lab {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }

  .bento-tile {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 20px;
    border-radius: var(--radius-xl);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    container-type: inline-size;
    min-width: 0;
  }

  .bento-tile--wide {
    grid-column: span 2;
  }

  .bento-tile__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .bento-tile__head h3 {
    margin: 0;
    font-size: 1rem;
    color: var(--color-primary);
  }

  .bento-tile__desc {
    margin: 0;
    font-size: 0.85rem;
    line-height: 1.55;
    color: var(--color-secondary);
    text-wrap: pretty;
  }

  .kbd-lab {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: auto;
  }

  .kbd-lab__controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .wireframe-desk {
    display: grid;
    grid-template-columns: 78px minmax(0, 1fr);
    gap: 10px;
    padding: 12px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    min-height: 112px;
  }

  .wireframe-desk[data-sidebar="closed"] {
    grid-template-columns: minmax(0, 1fr);
  }

  .wireframe-desk__side {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .wireframe-desk__side span {
    height: 8px;
    border-radius: 3px;
    background: var(--color-surface-active);
  }

  .wireframe-desk__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .wireframe-desk__grid[data-cols="1"] {
    grid-template-columns: minmax(0, 1fr);
  }

  .wireframe-desk__grid[data-cols="3"] {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .wireframe-desk__grid[data-cols="A"] {
    grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
  }

  .wireframe-desk__grid div {
    min-height: 36px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .i18n-sim {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: auto;
  }

  .i18n-sim__switches {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .i18n-result {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
  }

  .i18n-result strong {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.96rem;
    color: var(--color-primary);
  }

  .og-preview-box {
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    overflow: hidden;
    background: var(--color-neutral);
    aspect-ratio: 1200 / 630;
  }

  .og-preview-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .stack-detail {
    margin-top: auto;
    padding: 14px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .stack-detail__top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .stack-detail__role {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.55;
    color: var(--color-primary);
  }

  .stack-detail__boundary {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .blueprint-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .features-studio :global([data-slot="field"].blueprint-search) {
    flex: 1 1 260px;
    max-width: 380px;
  }

  .features-studio :global([data-slot="input-group"].studio-input-group) {
    display: flex;
    align-items: center;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .features-studio :global([data-slot="input"].studio-input) {
    width: 100%;
    height: 36px;
    padding: 0 12px;
    border: none;
    background: transparent;
    color: var(--color-primary);
    font-size: 0.86rem;
  }

  .features-studio :global([data-slot="input-clear"].studio-input-clear) {
    height: 28px;
    margin-right: 4px;
    color: var(--color-secondary);
  }

  .blueprint-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(265px, 1fr));
    gap: 12px;
  }

  .cap-card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    transition: border-color 160ms ease;
    content-visibility: auto;
    contain-intrinsic-size: 160px;
  }

  .cap-card__title {
    margin: 0;
    font-size: 0.92rem;
    line-height: 1.35;
    color: var(--color-primary);
  }

  .cap-card__badge {
    margin-inline-start: 4px;
    vertical-align: middle;
    white-space: nowrap;
  }

  .cap-card__badge[data-category="publishing"] {
    --badge-accent: var(--color-accent-cobalt);
    --badge-bg: var(--color-accent-cobalt-soft);
  }

  .cap-card__badge[data-category="garden"] {
    --badge-accent: var(--color-accent-emerald);
    --badge-bg: var(--color-accent-emerald-soft);
  }

  .cap-card__badge[data-category="ai"] {
    --badge-accent: var(--color-accent-violet);
    --badge-bg: var(--color-accent-violet-soft);
  }

  .cap-card__badge[data-category="community"] {
    --badge-accent: var(--color-accent-rose);
    --badge-bg: var(--color-accent-rose-soft);
  }

  .cap-card__badge[data-category="infra"] {
    --badge-accent: var(--color-accent-teal);
    --badge-bg: var(--color-accent-teal-soft);
  }

  .cap-card__badge[data-category] {
    border-color: color-mix(in oklab, var(--badge-accent) 35%, transparent);
    background: var(--badge-bg);
    color: var(--badge-accent);
  }

  .cap-card__summary {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .cap-card__foot {
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px solid var(--color-border);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .cap-card__spec {
    font-size: 0.72rem;
    color: var(--color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cap-card__link {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--color-tertiary);
    text-decoration: none;
    white-space: nowrap;
  }

  .blueprint-empty {
    padding: 32px 20px;
    text-align: center;
    border-radius: var(--radius-lg);
    border: 1px dashed var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-secondary);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .features-studio :global([data-slot="button"].studio-btn) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: auto;
    padding: 9px 14px;
    border-radius: var(--radius-md);
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      transform 140ms var(--ease-out),
      background-color 150ms ease,
      border-color 150ms ease;
  }

  .features-studio :global([data-slot="button"].studio-btn:active) {
    transform: scale(0.97);
  }

  .features-studio :global([data-slot="button"].studio-btn--primary) {
    border: 1px solid var(--color-tertiary);
    background: var(--color-tertiary);
    color: #ffffff;
  }

  .features-studio :global([data-slot="button"].studio-btn--subtle) {
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
  }

  .btn-kbd {
    padding: 1px 5px;
    border-radius: 4px;
    border: 1px solid color-mix(in srgb, #ffffff 35%, transparent);
    background: color-mix(in srgb, #000000 16%, transparent);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.72rem;
    color: #ffffff;
  }

  .studio-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 8px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.84rem;
    font-weight: 600;
    text-decoration: none;
    transition:
      border-color 150ms ease,
      color 150ms ease,
      transform 140ms var(--ease-out);
  }

  .studio-link:active {
    transform: scale(0.97);
  }

  .studio-link--mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.78rem;
  }

  .studio-link--accent {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  .hero-enter {
    opacity: 0;
    transform: translateY(10px);
    animation: hero-rise 360ms var(--ease-out) forwards;
  }

  .hero-enter--1 {
    animation-delay: 0ms;
  }

  .hero-enter--2 {
    animation-delay: 60ms;
  }

  .hero-enter--3 {
    animation-delay: 110ms;
  }

  @keyframes hero-rise {
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (hover: hover) and (pointer: fine) {
    .cap-card:hover {
      border-color: var(--color-border-strong);
    }

    .studio-link:hover {
      border-color: var(--color-tertiary);
      color: var(--color-tertiary);
    }

    .features-studio :global([data-slot="button"].studio-btn--primary:hover) {
      background: var(--color-tertiary-hover);
      border-color: var(--color-tertiary-hover);
    }

    .features-studio :global([data-slot="button"].studio-btn--subtle:hover) {
      border-color: var(--color-tertiary);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hero-enter {
      opacity: 1;
      transform: none;
      animation: none;
    }

    .features-studio :global([data-slot="tabs-indicator"].workbench-indicator),
    .features-studio :global([data-slot="segmented-control-indicator"].seg-indicator) {
      transition: none;
    }
  }

  @media (max-width: 960px) {
    .workbench-stage {
      grid-template-columns: minmax(0, 1fr);
      padding: 18px;
    }

    .bento-lab {
      grid-template-columns: minmax(0, 1fr);
    }

    .bento-tile--wide {
      grid-column: span 1;
    }
  }

  @media (max-width: 640px) {
    .features-studio {
      gap: 40px;
    }

    .posse-switches {
      grid-template-columns: minmax(0, 1fr);
    }

    .http-header {
      margin-left: 0;
    }
  }
</style>
