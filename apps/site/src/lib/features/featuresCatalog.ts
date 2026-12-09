import type { Locale } from "../i18n/locale"
import type { ContentType } from "../models/content"

export type FeaturePillarId = "stream" | "garden" | "agents" | "os"
export type VisibilityDemoId = "public" | "unlisted" | "protected" | "scheduled"
export type MaturityDemoId = "seedling" | "budding" | "evergreen"
export type ProtocolModeId = "html" | "markdown" | "llms" | "mcp"
export type PosseChannelId = "x" | "facebook" | "zalo" | "linkedin"
export type StackNodeId = "edge" | "app" | "data" | "media" | "auth"
export type CapabilityCategory = "all" | "publishing" | "garden" | "ai" | "community" | "infra"

export interface FeaturesTelemetry {
  totalPublished: number
  byType: Record<ContentType, number>
  publicNotes: number
  tagsCount: number
  shelfCount: number
  releaseVersion: string
  releaseSha: string
  origin: string
}

export interface LocalizedText {
  en: string
  vi: string
  zh: string
}

export interface FormatDemoSpec {
  id: ContentType
  icon: string
  accent: "cobalt" | "emerald" | "amber" | "violet" | "rose" | "teal" | "tertiary"
  label: LocalizedText
  tagline: LocalizedText
  route: string
  sampleTitle: LocalizedText
  sampleBody: LocalizedText
  sampleMeta: string
  sampleExtra?: string
}

export interface VisibilityDemoSpec {
  id: VisibilityDemoId
  label: LocalizedText
  badge: string
  summary: LocalizedText
}

export interface GardenRefNode {
  id: string
  kind: "memo" | "article" | "shelf"
  title: LocalizedText
  excerpt: LocalizedText
  backlinks: number
  href: string
}

export interface GardenTaskItem {
  id: string
  label: LocalizedText
  done: boolean
}

export interface ProtocolDemoSpec {
  id: ProtocolModeId
  label: LocalizedText
  method: "GET" | "POST"
  endpoint: string
  acceptHeader: string
  responseType: string
  summary: LocalizedText
  snippet: string
  liveHref?: string
}

export interface StackNodeSpec {
  id: StackNodeId
  layer: string
  title: string
  tech: string
  role: LocalizedText
  boundary: LocalizedText
}

export interface CapabilityItem {
  id: string
  category: Exclude<CapabilityCategory, "all">
  title: LocalizedText
  summary: LocalizedText
  spec: string
  href?: string
}

export interface PillarMeta {
  id: FeaturePillarId
  index: string
  label: LocalizedText
  headline: LocalizedText
  narrative: LocalizedText
  highlights: LocalizedText[]
  tryHref: string
  tryLabel: LocalizedText
}

export function pickText(text: LocalizedText, locale: Locale): string {
  return text[locale] ?? text.en
}

export const PILLARS: readonly PillarMeta[] = [
  {
    id: "stream",
    index: "01",
    label: { en: "Publishing Stream", vi: "Dòng xuất bản", zh: "统一出版流" },
    headline: {
      en: "One chronological stream, seven native formats",
      vi: "Một dòng thời gian duy nhất, bảy định dạng bản địa",
      zh: "一条时间线，承载七种原生内容形态",
    },
    narrative: {
      en: "Every thought — from a two-line post to a translated essay, cinema film, quote card, or Shiki-highlighted snippet — shares one table, one feed, and one keyboard-navigable workspace.",
      vi: "Mọi ý tưởng — từ ghi chép hai dòng đến bài luận đa ngữ, rạp phim, trích dẫn hay đoạn mã tô màu Shiki — dùng chung một bảng dữ liệu, một dòng tin và một không gian làm việc điều khiển bằng phím tắt.",
      zh: "无论是两行随想、多语言长文、影院视频、摘录卡片还是 Shiki 高亮代码，全部归于同一内容模型、同一信息流与同一键盘优先工作台。",
    },
    highlights: [
      {
        en: "1–3 column masonry, Cinema mode & 365-day activity heatmap date jumps",
        vi: "Bố cục 1–3 cột, chế độ rạp phim & biểu đồ nhiệt 365 ngày nhảy theo ngày",
        zh: "1–3 列自由切换、影院模式与 365 天活跃热力图按日跳转",
      },
      {
        en: "Draft, scheduled auto-publish, unlisted, and Argon2id password-protected posts",
        vi: "Nháp, hẹn giờ tự động đăng, ẩn danh mục và bài viết khóa mật khẩu Argon2id",
        zh: "支持草稿、定时自动发布、不公开链接与 Argon2id 密码保护",
      },
      {
        en: "Automatic 301 slug aliases & reserved system paths prevent broken URLs",
        vi: "Tự động chuyển hướng 301 khi đổi slug & bảo vệ đường dẫn hệ thống",
        zh: "旧 Slug 自动 301 永久重定向与保留路径防冲突机制",
      },
    ],
    tryHref: "/",
    tryLabel: { en: "Open live stream", vi: "Mở dòng tin trực tiếp", zh: "打开实时动态流" },
  },
  {
    id: "garden",
    index: "02",
    label: { en: "Notes & Garden", vi: "Ghi chú & Vườn tri thức", zh: "笔记与知识花园" },
    headline: {
      en: "Private scratchpad that matures into public knowledge",
      vi: "Sổ tay riêng tư trưởng thành thành tri thức công khai",
      zh: "从私密草稿自然生长为公开数字花园",
    },
    narrative: {
      en: "Capture raw thoughts via web, clipboard image upload, or Telegram quick-capture. Organize with Spaces, 4-digit soft PIN locks, drag-reorder checklists, and bidirectional knowledge links — then promote mature notes into articles.",
      vi: "Ghi nhanh ý tưởng qua web, dán ảnh clipboard hoặc Telegram. Phân loại theo Space, khóa PIN 4 chữ số, bảng tác vụ kéo thả và liên kết hai chiều — rồi nâng cấp ghi chú chín muồi thành bài viết.",
      zh: "通过网页、剪贴板直传图片或 Telegram 快速捕捉灵感，使用 Space 分区、4 位软 PIN 锁、可拖拽清单与双向链接梳理，再一键升格为正式文章。",
    },
    highlights: [
      {
        en: "Maturity stages (Seedling → Budding → Evergreen) with hover preview cards",
        vi: "Cấp độ trưởng thành (Hạt mầm → Nảy chồi → Thường xanh) kèm thẻ xem trước",
        zh: "知识成熟度演进（幼苗 → 发芽 → 常青）与悬停预览卡片",
      },
      {
        en: "Timeline, Task Table, Calendar, Attachments & soft-delete Recycle Bin views",
        vi: "Chế độ dòng thời gian, bảng tác vụ, lịch, tệp đính kèm & thùng rác mềm",
        zh: "时间线、任务表格、日历、附件与软删除回收站多视图协同",
      },
      {
        en: "One-click AI promotion from private memo to structured CMS article draft",
        vi: "Chuyển ghi chú thành bản nháp bài viết CMS có cấu trúc chỉ với một chạm",
        zh: "借助 AI 一键将私人笔记升格为结构化 CMS 文章草稿",
      },
    ],
    tryHref: "/?view=notes",
    tryLabel: { en: "Browse public garden", vi: "Xem vườn ghi chú công khai", zh: "浏览公开花园" },
  },
  {
    id: "agents",
    index: "03",
    label: { en: "AI & Agent Web", vi: "AI & Web cho Agent", zh: "AI 与 Agent 原生" },
    headline: {
      en: "Built for curious readers and autonomous agents alike",
      vi: "Thiết kế cho cả độc giả lẫn AI Agent tự hành",
      zh: "既为人类阅读打磨，也为自主 Agent 构建",
    },
    narrative: {
      en: "Every public page speaks clean Markdown via HTTP content negotiation. Grounded RAG Q&A cites only verified published sources, while scoped Bearer tokens, OpenAPI 3.1, MCP, and WebMCP let agents collaborate safely.",
      vi: "Mọi trang công khai đều trả về Markdown sạch qua đàm phán nội dung HTTP. Hỏi đáp RAG chỉ trích dẫn từ nguồn đã xuất bản, trong khi token Bearer phân quyền, OpenAPI 3.1, MCP và WebMCP giúp Agent cộng tác an toàn.",
      zh: "所有公开页面均支持 HTTP 内容协商输出纯净 Markdown。语义问答严格溯源已发布内容，并配合细粒度作用域 API、OpenAPI 3.1、MCP 与 WebMCP 实现安全协作。",
    },
    highlights: [
      {
        en: "Grounded /ask semantic RAG over pgvector embeddings with clickable citations",
        vi: "Hỏi đáp ngữ nghĩa /ask trên pgvector kèm trích dẫn mở ngay ngăn đọc",
        zh: "基于向量检索的 /ask 语义问答，每条结论皆可点击直达原文",
      },
      {
        en: "Accept: text/markdown & ?format=md YAML frontmatter across posts, notes & pages",
        vi: "Accept: text/markdown & ?format=md xuất YAML frontmatter cho bài, ghi chú & trang",
        zh: "全站支持 Accept: text/markdown 与 ?format=md 输出 YAML Frontmatter",
      },
      {
        en: "Scoped Bearer REST API, /llms.txt discovery, MCP server & WebMCP ui-sdk bridge",
        vi: "REST API phân quyền, tệp khám phá /llms.txt, máy chủ MCP & cầu nối WebMCP",
        zh: "细粒度 Bearer REST API、/llms.txt 索引、MCP 服务与 WebMCP 交互桥接",
      },
    ],
    tryHref: "/ask",
    tryLabel: { en: "Try Ask anh.pw", vi: "Thử Ask anh.pw", zh: "体验 Ask anh.pw" },
  },
  {
    id: "os",
    index: "04",
    label: { en: "Personal OS & POSSE", vi: "Personal OS & POSSE", zh: "个人系统与分发" },
    headline: {
      en: "Own your canonical words, syndicate everywhere",
      vi: "Làm chủ bản gốc tại anh.pw, lan tỏa khắp mọi nơi",
      zh: "掌控规范源头，多平台优雅分发",
    },
    narrative: {
      en: "Publish once on your own domain and syndicate with canonical links to 𝕏, Facebook, Zalo OA, and LinkedIn. Keep living Personal OS snapshots (/now, /shelf, /daily) and moderate social SSO comments in one tap from Telegram.",
      vi: "Xuất bản một lần trên tên miền riêng và tự động chia sẻ kèm liên kết gốc tới 𝕏, Facebook, Zalo OA, LinkedIn. Duy trì /now, /shelf, /daily sống động và duyệt bình luận một chạm qua Telegram.",
      zh: "在自有域名一次发布，即可携带规范链接同步至 𝕏、Facebook、Zalo OA 与 LinkedIn；配合 /now、/shelf、/daily 个人系统页面，并通过 Telegram 一键审核评论。",
    },
    highlights: [
      {
        en: "Live /now aggregator pulls #now memos, daily highlights & active shelf reading",
        vi: "Trang /now tự tổng hợp ghi chú #now, nhật ký gần đây & mục đang đọc trên /shelf",
        zh: "/now 自动汇聚 #now 笔记、近期日常与 /shelf 在读书目",
      },
      {
        en: "POSSE syndication to 𝕏, Facebook Page, Zalo OA & LinkedIn with dry-run verify",
        vi: "Đăng chéo POSSE tới 𝕏, Facebook Page, Zalo OA & LinkedIn có kiểm thử token",
        zh: "POSSE 跨平台同步至 𝕏、Facebook、Zalo OA 与 LinkedIn，支持干跑校验",
      },
      {
        en: "Keycloak reader SSO + Telegram 1-tap moderation → auto-trust after 3 approvals",
        vi: "Đăng nhập độc giả Keycloak + duyệt Telegram 1 chạm → tự duyệt sau 3 lần hợp lệ",
        zh: "Keycloak 读者登录 + Telegram 一键审核 → 累计 3 次通过自动信任免审",
      },
    ],
    tryHref: "/now",
    tryLabel: { en: "Visit /now", vi: "Xem trang /now", zh: "访问 /now" },
  },
]

export const FORMAT_DEMOS: readonly FormatDemoSpec[] = [
  {
    id: "article",
    icon: "📰",
    accent: "cobalt",
    label: { en: "Article", vi: "Bài viết", zh: "文章" },
    tagline: {
      en: "Long-form Markdown with cover media, TOC, SEO overrides & trilingual editions",
      vi: "Bài dài Markdown có ảnh bìa, mục lục, SEO riêng và bản dịch đa ngữ",
      zh: "支持封面图、目录、独立 SEO 与三语译本的长篇 Markdown 文章",
    },
    route: "/articles",
    sampleTitle: {
      en: "Designing a calm, self-hosted digital desk",
      vi: "Thiết kế một góc viết tự vận hành và tĩnh lặng",
      zh: "设计一座沉静、自托管的个人数字工作台",
    },
    sampleBody: {
      en: "Structured prose with Shiki syntax highlighting, bidirectional [[Knowledge Refs]], and instant Quick Reader support.",
      vi: "Văn bản có cấu trúc, tô màu mã Shiki, liên kết tri thức hai chiều [[Knowledge Refs]] và mở đọc nhanh không rời dòng tin.",
      zh: "结构化长文排版，内置 Shiki 代码高亮、双向知识引用与快速阅读抽屉。",
    },
    sampleMeta: "6 min read · VI / EN / ZH",
  },
  {
    id: "post",
    icon: "✏️",
    accent: "tertiary",
    label: { en: "Post", vi: "Ghi chép", zh: "动态" },
    tagline: {
      en: "Short microblog entries that flow straight into the reverse-chron stream",
      vi: "Dòng trạng thái ngắn gọn xuất hiện trực tiếp trong dòng thời gian",
      zh: "轻快直达时间流的短篇思考与日常记录",
    },
    route: "/posts",
    sampleTitle: {
      en: "Shipped segmented progress bars for task checklists",
      vi: "Vừa hoàn thiện thanh tiến độ phân đoạn cho danh sách tác vụ",
      zh: "上线了任务清单的分段式进度条",
    },
    sampleBody: {
      en: "Small tactile details compound: subtle press scale, zero layout shift, and instant state persistence.",
      vi: "Những chi tiết tinh tế cộng hưởng: phản hồi nhấn nhẹ, không giật bố cục và lưu trạng thái tức thì.",
      zh: "微小触感细节不断叠加：克制的按压反馈、零布局抖动与即时状态持久化。",
    },
    sampleMeta: "micro-post · #craft #ui",
  },
  {
    id: "quote",
    icon: "❝",
    accent: "amber",
    label: { en: "Quote", vi: "Trích dẫn", zh: "摘录" },
    tagline: {
      en: "Typographic excerpts linked back to books, papers, and Shelf reflections",
      vi: "Những câu trích dẫn đẹp mắt kết nối trực tiếp tới sách và trang Shelf",
      zh: "带有典雅排版的灵感摘录，可直接关联书架与笔记",
    },
    route: "/quotes",
    sampleTitle: {
      en: "On invisible craftsmanship",
      vi: "Về những chi tiết vô hình",
      zh: "关于看不见的工艺",
    },
    sampleBody: {
      en: "“Simplicity is about subtracting the obvious and adding the meaningful.” — John Maeda",
      vi: "“Sự giản đơn là lược bỏ điều hiển nhiên và giữ lại điều thực sự có ý nghĩa.” — John Maeda",
      zh: "“简约在于减去显而易见，增添真正有意义的部分。” — John Maeda",
    },
    sampleMeta: "/quotes · linked to Shelf",
  },
  {
    id: "link",
    icon: "🔗",
    accent: "teal",
    label: { en: "Link", vi: "Liên kết", zh: "书签" },
    tagline: {
      en: "Auto-unfurled bookmarks with OpenGraph metadata, commentary & affiliate transparency",
      vi: "Liên kết tự động lấy thẻ xem trước, ghi chú cá nhân và minh bạch nguồn",
      zh: "自动抓取元信息的精选网页书签，支持点评与透明标注",
    },
    route: "/links",
    sampleTitle: {
      en: "Web Platform Baseline & Modern CSS Primitives",
      vi: "Chuẩn Web hiện đại & các nguyên thủy CSS mới",
      zh: "现代 Web 平台 Baseline 与原生 CSS 能力",
    },
    sampleBody: {
      en: "Automatic URL unfurling extracts title, favicon, and preview summary directly inside the composer.",
      vi: "Tự động phân tích URL để trích xuất tiêu đề, mô tả và xem trước ngay trong trình soạn thảo.",
      zh: "在编辑器中自动解析链接标题、摘要与预览信息。",
    },
    sampleMeta: "web.dev ↗ · auto-unfurled",
  },
  {
    id: "image",
    icon: "📸",
    accent: "rose",
    label: { en: "Image", vi: "Hình ảnh", zh: "影像" },
    tagline: {
      en: "Cloudflare R2 CDN galleries with Sharp thumbnails and PhotoSwipe zoom lightbox",
      vi: "Bộ sưu tập ảnh trên Cloudflare R2 kèm ảnh thu nhỏ Sharp và phóng to PhotoSwipe",
      zh: "基于 Cloudflare R2 CDN、Sharp 缩略图与 PhotoSwipe 灯箱的影像画廊",
    },
    route: "/images",
    sampleTitle: {
      en: "Morning coffee & desk light, Saigon",
      vi: "Cà phê sáng và ánh nắng bàn làm việc, Sài Gòn",
      zh: "清晨咖啡与书桌光影",
    },
    sampleBody: {
      en: "Responsive aspect-ratio preservation, configurable Markdown image sizing (![alt|md](url)), and zero CLS.",
      vi: "Giữ tỷ lệ khung hình chuẩn, tùy chỉnh cỡ ảnh Markdown (![alt|md](url)) và không nhảy bố cục.",
      zh: "保留原始宽高比，支持 Markdown 图片尺寸标记 (![alt|md](url)) 且零抖动。",
    },
    sampleMeta: "assets.anh.pw · 1600×1067 · WebP",
  },
  {
    id: "code",
    icon: "💻",
    accent: "violet",
    label: { en: "Code", vi: "Mã nguồn", zh: "代码" },
    tagline: {
      en: "Shiki server-highlighted snippets with dual light/dark themes and 1-click copy",
      vi: "Đoạn mã tô màu phía máy chủ bằng Shiki tương thích sáng/tối và sao chép 1 chạm",
      zh: "服务端 Shiki 语法高亮代码片段，适配明暗主题并支持一键复制",
    },
    route: "/code",
    sampleTitle: {
      en: "HTTP Markdown Content Negotiation",
      vi: "Đàm phán nội dung HTTP Markdown",
      zh: "HTTP Markdown 内容协商",
    },
    sampleBody: {
      en: "Server-side syntax highlighting ships zero runtime parser JavaScript to readers.",
      vi: "Tô màu cú pháp phía máy chủ giúp không phải tải thư viện phân tích mã nặng về trình duyệt.",
      zh: "服务端完成代码高亮渲染，客户端无需加载沉重解析器。",
    },
    sampleMeta: "typescript · shiki",
    sampleExtra: `const accept = req.headers.get("accept") ?? ""\nif (accept.includes("text/markdown")) return markdownResponse(doc)`,
  },
  {
    id: "video",
    icon: "🎥",
    accent: "emerald",
    label: { en: "Video", vi: "Video", zh: "视频" },
    tagline: {
      en: "Self-hosted or embedded clips presented in a dedicated Cinema modal view",
      vi: "Video tự lưu trữ hoặc nhúng với chế độ xem rạp phim riêng biệt",
      zh: "支持自托管与外部嵌入视频，提供专属影院弹窗体验",
    },
    route: "/videos",
    sampleTitle: {
      en: "AI Film Experiments & Motion Studies",
      vi: "Thử nghiệm phim AI & nghiên cứu chuyển động",
      zh: "AI 短片实验与动态研究",
    },
    sampleBody: {
      en: "Watch in-place inside the Films cinema view with keyboard navigation and poster previews.",
      vi: "Xem trực tiếp trong giao diện rạp phim với điều hướng bàn phím và ảnh đại diện sắc nét.",
      zh: "在影院视图中沉浸播放，支持键盘切换与封面预览。",
    },
    sampleMeta: "Films cinema · 4K stream",
  },
]

export const VISIBILITY_DEMOS: readonly VisibilityDemoSpec[] = [
  {
    id: "public",
    label: { en: "Public", vi: "Công khai", zh: "公开" },
    badge: "PUBLIC",
    summary: {
      en: "Indexed in feed, search, /llms.txt, and RAG embeddings.",
      vi: "Hiển thị trên dòng tin, tìm kiếm, /llms.txt và kho RAG.",
      zh: "出现在信息流、全站搜索、/llms.txt 与 RAG 索引中。",
    },
  },
  {
    id: "unlisted",
    label: { en: "Unlisted", vi: "Ẩn danh mục", zh: "仅链接可见" },
    badge: "UNLISTED",
    summary: {
      en: "Accessible only via direct URL; excluded from feeds and search.",
      vi: "Chỉ mở được qua đường dẫn trực tiếp; ẩn khỏi dòng tin và tìm kiếm.",
      zh: "仅凭直链访问，不出现在公开列表与搜索结果中。",
    },
  },
  {
    id: "protected",
    label: { en: "Protected", vi: "Khóa mật khẩu", zh: "密码保护" },
    badge: "ARGON2ID",
    summary: {
      en: "Sealed with Argon2id hash; OG card masks title & body until unlocked.",
      vi: "Bảo vệ bằng băm Argon2id; ảnh OG tự động che tiêu đề cho đến khi mở khóa.",
      zh: "采用 Argon2id 哈希加密，未解锁前连 OG 卡片标题也会自动脱敏。",
    },
  },
  {
    id: "scheduled",
    label: { en: "Scheduled", vi: "Hẹn giờ", zh: "定时发布" },
    badge: "AUTO-PUB",
    summary: {
      en: "Middleware publishes automatically at scheduledAt with zero cron drift.",
      vi: "Middleware tự động xuất bản đúng thời điểm scheduledAt không cần cron ngoài.",
      zh: "到达 scheduledAt 后由中间件自动发布，无需外部定时任务。",
    },
  },
]

export const INITIAL_GARDEN_TASKS: readonly GardenTaskItem[] = [
  {
    id: "t1",
    label: {
      en: "Capture meeting insight via Telegram bot",
      vi: "Ghi nhanh ý tưởng qua Telegram bot",
      zh: "通过 Telegram 机器人快速记录灵感",
    },
    done: true,
  },
  {
    id: "t2",
    label: {
      en: "Attach architecture diagram from clipboard",
      vi: "Dán sơ đồ kiến trúc trực tiếp từ clipboard",
      zh: "从剪贴板直接粘贴架构图",
    },
    done: true,
  },
  {
    id: "t3",
    label: {
      en: "Link related Shelf book & promote to article",
      vi: "Gắn liên kết sách từ Shelf & chuyển thành bài viết",
      zh: "关联书架读物并升格为正式文章",
    },
    done: false,
  },
]

export const GARDEN_REFS: readonly GardenRefNode[] = [
  {
    id: "ref-graph",
    kind: "memo",
    title: {
      en: "Digital Garden Maturity Model",
      vi: "Mô hình trưởng thành Vườn tri thức",
      zh: "数字花园成熟度模型",
    },
    excerpt: {
      en: "Ideas start as raw seedlings, earn citations as budding notes, and settle into evergreen references.",
      vi: "Ý tưởng bắt đầu từ hạt mầm, tích lũy liên kết khi nảy chồi và kết tinh thành ghi chú thường xanh.",
      zh: "想法从幼苗起步，经由不断引用成长为发芽笔记，最终沉淀为常青参考。",
    },
    backlinks: 7,
    href: "/?view=notes",
  },
  {
    id: "ref-shelf",
    kind: "shelf",
    title: {
      en: "The Laws of Simplicity — Shelf",
      vi: "The Laws of Simplicity — Tủ sách",
      zh: "《简约法则》— 书架记录",
    },
    excerpt: {
      en: "Every Shelf book, paper, or podcast links directly to the notes and quotes it inspired.",
      vi: "Mỗi cuốn sách, bài báo hay podcast trên Shelf đều nối trực tiếp tới ghi chú và trích dẫn liên quan.",
      zh: "书架中的每本书籍、论文或播客都与受其启发的笔记和摘录双向相连。",
    },
    backlinks: 4,
    href: "/shelf",
  },
  {
    id: "ref-ask",
    kind: "article",
    title: {
      en: "Grounded Semantic Q&A Architecture",
      vi: "Kiến trúc hỏi đáp ngữ nghĩa có trích dẫn",
      zh: "有据可查的语义问答架构",
    },
    excerpt: {
      en: "Vector chunks over public articles and garden notes power verifiable answers without hallucination.",
      vi: "Phân đoạn vector trên bài viết công khai và ghi chú vườn tri thức giúp câu trả lời luôn có nguồn kiểm chứng.",
      zh: "对公开文章与花园笔记建立向量切片，确保问答回答严格基于真实原文。",
    },
    backlinks: 5,
    href: "/ask",
  },
]

export const PROTOCOL_DEMOS: readonly ProtocolDemoSpec[] = [
  {
    id: "markdown",
    label: { en: "Markdown (?format=md)", vi: "Markdown (?format=md)", zh: "Markdown 协商" },
    method: "GET",
    endpoint: "/features?format=md",
    acceptHeader: "Accept: text/markdown",
    responseType: "text/markdown; charset=utf-8",
    summary: {
      en: "Any public post, quote, note, or system page returns clean YAML frontmatter + Markdown without HTML chrome.",
      vi: "Mọi bài viết, trích dẫn, ghi chú công khai hoặc trang hệ thống đều trả về YAML frontmatter + Markdown sạch cho LLM.",
      zh: "任意公开文章、摘录、笔记或系统页面均可直接返回带 YAML Frontmatter 的纯净 Markdown。",
    },
    snippet: `---
key: "features"
title: "Anatomy of a Personal Digital Desk"
locale: "en"
url: "https://anh.pw/features"
---

## 1. Unified Chronological Stream & 7 Native Formats
- 7 Formats: post, article, quote, link, image, code, video`,
    liveHref: "/features?format=md",
  },
  {
    id: "llms",
    label: { en: "/llms.txt Index", vi: "Chỉ mục /llms.txt", zh: "/llms.txt 索引" },
    method: "GET",
    endpoint: "/llms.txt",
    acceptHeader: "Accept: text/plain",
    responseType: "text/markdown; charset=utf-8",
    summary: {
      en: "Machine-first discovery manifest pointing agents to public JSON feeds, RAG endpoints, and authenticated OpenAPI docs.",
      vi: "Bản đồ khám phá dành cho máy chỉ đường tới nguồn JSON công khai, điểm hỏi đáp RAG và tài liệu OpenAPI.",
      zh: "面向 AI 助手的发现入口，集中索引公开 JSON 流、语义问答接口与认证管理 API。",
    },
    snippet: `# anh.pw
> Personal publishing site, digital garden, and notes workspace.

- Public Feed JSON: /api/feed.json
- Grounded RAG Q&A: POST /api/ai/ask
- Live Agent Guide: GET /api/agent/help
- OpenAPI 3.1 Spec: GET /api/agent/openapi.json`,
    liveHref: "/llms.txt",
  },
  {
    id: "mcp",
    label: { en: "Agent API & MCP", vi: "Agent API & MCP", zh: "Agent API 与 MCP" },
    method: "POST",
    endpoint: "/api/agent/notes/:id/promote",
    acceptHeader: "Authorization: Bearer anh_live_••••",
    responseType: "application/json",
    summary: {
      en: "Least-privilege scoped tokens (notes:*, content:*, media:*, pages:*) power both REST automation and the native MCP server.",
      vi: "Token phân quyền tối thiểu (notes:*, content:*, media:*, pages:*) vận hành cả REST API lẫn máy chủ MCP gốc.",
      zh: "细粒度作用域令牌同时驱动 REST 自动化与原生 MCP 服务器，安全可控。",
    },
    snippet: `curl -X POST https://anh.pw/api/agent/notes/8f2a.../promote \\
  -H "Authorization: Bearer $ANH_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"article","useAi":true,"status":"draft"}'

# → 201 Created { "id": "...", "slug": "...", "status": "draft" }`,
    liveHref: "/api/agent/help",
  },
  {
    id: "html",
    label: { en: "Grounded RAG (/ask)", vi: "RAG trích dẫn (/ask)", zh: "语义问答 (/ask)" },
    method: "POST",
    endpoint: "/api/ai/ask",
    acceptHeader: "Content-Type: application/json",
    responseType: "application/json",
    summary: {
      en: "Hybrid semantic + keyword retrieval answers questions strictly from Brian's own published writing, with clickable citation drawers.",
      vi: "Tìm kiếm lai ngữ nghĩa + từ khóa trả lời câu hỏi dựa nghiêm ngặt trên nội dung đã xuất bản, kèm trích dẫn mở ngăn đọc.",
      zh: "融合语义与关键词检索，严格依据已发布文章与公开笔记作答，并附可点击溯源引用。",
    },
    snippet: `{
  "question": "How does comment moderation work on anh.pw?",
  "answer": "Comments require Keycloak reader SSO, notify Telegram for 1-click approval, and auto-approve after 3 approved comments [1].",
  "citations": [
    { "index": 1, "title": "System Architecture", "href": "/features" }
  ]
}`,
    liveHref: "/ask",
  },
]

export const STACK_NODES: readonly StackNodeSpec[] = [
  {
    id: "edge",
    layer: "01 · EDGE",
    title: "Caddy Reverse Proxy",
    tech: "Auto TLS · HTTP/3 · Headers",
    role: {
      en: "Terminates HTTPS with automatic certificates, forwards clean client IPs, and routes anh.pw directly to the Astro SSR runtime.",
      vi: "Xử lý HTTPS chứng chỉ tự động, chuyển tiếp IP chuẩn và định tuyến trực tiếp anh.pw tới máy chủ Astro SSR.",
      zh: "自动签发 HTTPS 证书并支持 HTTP/3，将请求安全反代至 Astro SSR 服务。",
    },
    boundary: {
      en: "Zero third-party reverse proxy lock-in; systemd-managed self-hosted VPS.",
      vi: "Không phụ thuộc đám mây trung gian; vận hành trực tiếp trên VPS với systemd.",
      zh: "零第三方网关绑定，在自托管 VPS 上由 systemd 稳定守护。",
    },
  },
  {
    id: "app",
    layer: "02 · RUNTIME",
    title: "Bun + Astro SSR + Svelte 5",
    tech: "Runes · @ui-sdk/svelte · Resvg",
    role: {
      en: "Server-renders every route for instant first paint, hydrates selective Svelte 5 Runes islands, and generates PNG OG cards on the fly.",
      vi: "Render SSR tức thì mọi tuyến đường, chỉ nạp đảo tương tác Svelte 5 Runes cần thiết và tạo ảnh OG PNG trực tiếp.",
      zh: "全路由服务端渲染保证首屏速度，按需水合 Svelte 5 交互岛，并实时生成 PNG OG 卡片。",
    },
    boundary: {
      en: "WebMCP-ready @ui-sdk/svelte controls + Tailwind v4 + CSS custom property tokens.",
      vi: "Các điều khiển @ui-sdk/svelte sẵn sàng WebMCP + Tailwind v4 + hệ thống biến màu CSS.",
      zh: "原生支持 WebMCP 的 @ui-sdk/svelte 交互组件 + Tailwind v4 语义令牌。",
    },
  },
  {
    id: "data",
    layer: "03 · STORAGE",
    title: "PostgreSQL + Drizzle ORM",
    tech: "SQL Migrations · Embeddings · Graph",
    role: {
      en: "Stores content items, translations, memos, knowledge links, shelf items, API tokens, and semantic embeddings in one typed schema.",
      vi: "Lưu trữ bài viết, bản dịch, ghi chú, liên kết tri thức, Shelf, token API và vector ngữ nghĩa trong một lược đồ chuẩn hóa.",
      zh: "统一存储内容、多语言译文、笔记、知识图谱关系、书架、API 令牌与语义向量。",
    },
    boundary: {
      en: "Localhost-only database with versioned SQL migrations and automated backups.",
      vi: "Cơ sở dữ liệu chỉ mở nội bộ localhost, quản lý migration SQL theo phiên bản và sao lưu tự động.",
      zh: "仅监听本地回环地址，配合版本化 SQL 迁移与自动备份。",
    },
  },
  {
    id: "media",
    layer: "04 · MEDIA",
    title: "Cloudflare R2 + Sharp",
    tech: "assets.anh.pw · Thumbnails · Spaces",
    role: {
      en: "Processes uploads with Sharp for crisp thumbnails and serves immutable media through assets.anh.pw with space-aware isolation.",
      vi: "Xử lý ảnh tải lên bằng Sharp tạo ảnh thu nhỏ sắc nét và phân phối qua assets.anh.pw kèm cô lập theo Space.",
      zh: "通过 Sharp 自动生成缩略图，经由 assets.anh.pw 分发并按笔记 Space 隔离权限。",
    },
    boundary: {
      en: "Zero egress fees; locked-space media stays hidden even if notes are recycled.",
      vi: "Không phí băng thông đầu ra; tệp thuộc Space khóa vẫn ẩn kể cả khi ghi chú vào thùng rác.",
      zh: "零流出流量费用，锁定空间内的媒体资产即使笔记移入回收站仍保持隔离。",
    },
  },
  {
    id: "auth",
    layer: "05 · IDENTITY",
    title: "Keycloak Dual-Client OIDC",
    tech: "HMAC Cookies · Scoped Tokens",
    role: {
      en: "Separates admin CMS identity from social reader login, backed by HMAC-signed sessions and least-privilege Bearer tokens for agents.",
      vi: "Tách biệt hoàn toàn phiên quản trị CMS và đăng nhập bình luận độc giả, bảo vệ bằng cookie ký HMAC và token phân quyền.",
      zh: "严格分离管理员 CMS 身份与读者社交登录，并由 HMAC 会话与最小权限令牌加固。",
    },
    boundary: {
      en: "Middleware-enforced rate limiting, Argon2id post locks & Telegram moderation webhook.",
      vi: "Giới hạn tốc độ đăng nhập tại middleware, khóa bài Argon2id & webhook duyệt bình luận Telegram.",
      zh: "中间件登录限流、Argon2id 文章锁与经过密钥校验的 Telegram 审核回调。",
    },
  },
]

export const CAPABILITIES: readonly CapabilityItem[] = [
  {
    id: "unified-stream",
    category: "publishing",
    title: {
      en: "Unified 7-Format Feed",
      vi: "Dòng tin hợp nhất 7 định dạng",
      zh: "七形态统一信息流",
    },
    summary: {
      en: "Posts, articles, quotes, links, images, code, and videos in one filterable reverse-chronological stream.",
      vi: "Bài ngắn, bài dài, trích dẫn, liên kết, ảnh, mã nguồn và video trong một dòng tin lọc sâu.",
      zh: "短动态、长文、摘录、书签、图片、代码与视频汇聚于同一可筛选时间流。",
    },
    spec: "content_items · cursor pagination",
    href: "/",
  },
  {
    id: "bento-cinema",
    category: "publishing",
    title: {
      en: "1–3 Column Workspace & Cinema",
      vi: "Bố cục 1–3 cột & Rạp phim",
      zh: "1–3 列布局与影院模式",
    },
    summary: {
      en: "Switch column density with keys 1/2/3/A or launch the dedicated Films cinema modal.",
      vi: "Đổi mật độ cột bằng phím 1/2/3/A hoặc mở chế độ xem phim toàn màn hình.",
      zh: "按 1/2/3/A 键切换多列网格密度，或进入专属 Films 影院播放模式。",
    },
    spec: "keys: 1 · 2 · 3 · A · [",
    href: "/?view=films",
  },
  {
    id: "heatmap-daily",
    category: "publishing",
    title: {
      en: "365-Day Heatmap & Daily Archive",
      vi: "Biểu đồ nhiệt 365 ngày & Lưu trữ ngày",
      zh: "365 天热力图与每日归档",
    },
    summary: {
      en: "Visual yearly publishing cadence that jumps straight to /daily/YYYY-MM-DD snapshots.",
      vi: "Biểu đồ nhịp độ xuất bản cả năm cho phép nhảy thẳng tới từng ngày /daily/YYYY-MM-DD.",
      zh: "可视化全年创作节奏，点击任意日期直达 /daily/YYYY-MM-DD 归档页。",
    },
    spec: "GET /api/heatmap.json",
    href: "/tags",
  },
  {
    id: "visibility-gates",
    category: "publishing",
    title: {
      en: "Scheduled, Unlisted & Argon2id Locks",
      vi: "Hẹn giờ, Ẩn danh mục & Khóa Argon2id",
      zh: "定时、隐藏与 Argon2id 加密",
    },
    summary: {
      en: "Publish on schedule automatically or gate private essays behind Argon2id passwords with masked OG cards.",
      vi: "Tự động xuất bản theo lịch hoặc khóa bài riêng tư bằng Argon2id kèm ẩn thông tin trên ảnh OG.",
      zh: "支持自动定时发布、仅链接可见与 Argon2id 密码保护，OG 预览自动脱敏。",
    },
    spec: "Argon2id · middleware scheduler",
  },
  {
    id: "trilingual-engine",
    category: "publishing",
    title: {
      en: "Trilingual VI · EN · ZH Engine",
      vi: "Động cơ đa ngữ VI · EN · ZH",
      zh: "三语内容与回退引擎",
    },
    summary: {
      en: "Per-article translations, custom language fallback chains, hreflang tags, and localized UI.",
      vi: "Bản dịch theo từng bài viết, chuỗi dự phòng ngôn ngữ tùy chỉnh, thẻ hreflang và giao diện đa ngữ.",
      zh: "支持单篇多语译本、自定义回退链、hreflang 元标签与全站三语界面。",
    },
    spec: "?lang=vi|en|zh · hreflang",
  },
  {
    id: "slug-aliases",
    category: "publishing",
    title: {
      en: "301 Slug Aliases & Reserved Paths",
      vi: "Chuyển hướng 301 & Đường dẫn bảo lưu",
      zh: "301 别名与保留路径",
    },
    summary: {
      en: "Renaming a post preserves old URLs via 301 redirects while reserved paths protect system routes.",
      vi: "Đổi slug bài viết vẫn giữ nguyên liên kết cũ bằng 301 và không bao giờ đè tuyến hệ thống.",
      zh: "修改文章 Slug 自动保留旧链 301 跳转，保留路径表防止冲突系统路由。",
    },
    spec: "slug_aliases · reserved_paths",
  },
  {
    id: "markdown-studio",
    category: "publishing",
    title: {
      en: "Enhanced Markdown & Shiki Highlighting",
      vi: "Markdown nâng cao & Tô màu Shiki",
      zh: "增强 Markdown 与 Shiki 高亮",
    },
    summary: {
      en: "Configurable image sizing (![alt|size]), table sorting/alignment, URL unfurling, and PhotoSwipe lightbox.",
      vi: "Tùy chỉnh cỡ ảnh (![alt|size]), căn chỉnh/sắp xếp bảng, xem trước URL và phóng to ảnh PhotoSwipe.",
      zh: "支持图片尺寸后缀、表格排序对齐、链接预览解析与 PhotoSwipe 灯箱。",
    },
    spec: "@startdoing/markdown-editor",
  },
  {
    id: "digital-garden",
    category: "garden",
    title: {
      en: "Digital Garden Maturity Stages",
      vi: "Cấp độ trưởng thành Vườn tri thức",
      zh: "数字花园成熟度阶段",
    },
    summary: {
      en: "Track ideas as Seedling, Budding, or Evergreen with dedicated maturity badges and OG cards.",
      vi: "Theo dõi ghi chú theo Hạt mầm, Nảy chồi hay Thường xanh kèm huy hiệu và ảnh OG riêng.",
      zh: "以幼苗、发芽、常青标记笔记成熟度，并自动生成对应 OG 卡片。",
    },
    spec: "seedling · budding · evergreen",
    href: "/?view=notes",
  },
  {
    id: "knowledge-graph",
    category: "garden",
    title: {
      en: "Bidirectional Knowledge Graph & Hover Cards",
      vi: "Đồ thị tri thức hai chiều & Thẻ xem trước",
      zh: "双向知识图谱与悬停卡片",
    },
    summary: {
      en: "Cross-link notes, articles, quotes, and shelf items with live backlinks and Quick Reader overlay.",
      vi: "Liên kết chéo ghi chú, bài viết, trích dẫn và Shelf với backlinks tự động và ngăn đọc nhanh.",
      zh: "在笔记、文章、摘录与书架间建立双向引用，支持悬停预览与快速阅读抽屉。",
    },
    spec: "knowledge_links · backlinks",
    href: "/now",
  },
  {
    id: "locked-spaces",
    category: "garden",
    title: {
      en: "Spaces & 4-Digit Soft PIN Lock",
      vi: "Không gian Space & Khóa PIN 4 số",
      zh: "独立 Space 与 4 位软 PIN 锁",
    },
    summary: {
      en: "Partition private memos into Spaces with an auto-focused 4-digit passcode and isolated media visibility.",
      vi: "Tách ghi chú theo từng Space với mã PIN 4 chữ số tự động chọn ô và cô lập ảnh đính kèm.",
      zh: "按空间隔离私人笔记与附件，提供自动聚焦的 4 位移动端 PIN 锁。",
    },
    spec: "SpacePasscodeInput · OTP UI",
  },
  {
    id: "tasks-table-dnd",
    category: "garden",
    title: {
      en: "Task Table, Drag-Reorder & Segmented Progress",
      vi: "Bảng tác vụ, Kéo thả & Thanh tiến độ",
      zh: "任务表格、拖拽排序与分段进度",
    },
    summary: {
      en: "Manage checklist memos in Timeline, Table, Calendar, Attachments, or Recycle Bin views.",
      vi: "Quản lý danh sách việc cần làm theo dòng thời gian, bảng linh hoạt, lịch, tệp đính kèm hay thùng rác.",
      zh: "支持时间线、灵活表格、日历、附件与回收站视图，以及清单拖拽重排。",
    },
    spec: "NotesTasksTable · soft-delete",
  },
  {
    id: "clipboard-capture",
    category: "garden",
    title: {
      en: "1-Click Clipboard Image & Note Capture",
      vi: "Lưu ghi chú & ảnh từ Clipboard 1 chạm",
      zh: "剪贴板图片与笔记一键捕捉",
    },
    summary: {
      en: "Capture text or screenshots from your clipboard directly from ⌘K into R2-backed notes.",
      vi: "Dán văn bản hoặc ảnh chụp màn hình trực tiếp từ ⌘K thành ghi chú lưu ảnh trên R2.",
      zh: "在 ⌘K 命令面板中一键读取剪贴板文字或截图并自动上传至 R2。",
    },
    spec: "⌘K → Quick save clipboard",
  },
  {
    id: "note-promotion",
    category: "garden",
    title: {
      en: "Promote Note → Article Draft",
      vi: "Nâng cấp Ghi chú → Bản nháp Bài viết",
      zh: "笔记一键升格为文章草稿",
    },
    summary: {
      en: "Turn a raw memo into a structured, AI-polished CMS draft while keeping origin provenance.",
      vi: "Biến ghi chú thô thành bản nháp bài viết chỉnh chu nhờ AI mà vẫn giữ mạch ý tưởng gốc.",
      zh: "一键将成熟笔记扩展为结构化文章草稿，无缝衔接私人思考与公开写作。",
    },
    spec: "POST /api/agent/notes/:id/promote",
  },
  {
    id: "ask-rag",
    category: "ai",
    title: {
      en: "Ask anh.pw Grounded RAG Q&A",
      vi: "Hỏi đáp RAG có trích dẫn Ask anh.pw",
      zh: "Ask anh.pw 溯源语义问答",
    },
    summary: {
      en: "Semantic search + LLM synthesis strictly grounded in published articles and public notes.",
      vi: "Tìm kiếm ngữ nghĩa kết hợp tổng hợp AI dựa hoàn toàn trên bài viết và ghi chú công khai.",
      zh: "结合向量检索与大模型生成，严格基于已发布文章与公开笔记给出可验证回答。",
    },
    spec: "POST /api/ai/ask · citations",
    href: "/ask",
  },
  {
    id: "markdown-negotiation",
    category: "ai",
    title: {
      en: "HTTP Markdown Content Negotiation",
      vi: "Đàm phán nội dung HTTP Markdown",
      zh: "HTTP Markdown 内容协商",
    },
    summary: {
      en: "Send Accept: text/markdown or ?format=md on public pages for zero-noise YAML + Markdown.",
      vi: "Gửi Accept: text/markdown hoặc ?format=md trên các trang công khai để nhận YAML + Markdown thuần.",
      zh: "通过 Accept: text/markdown 或 ?format=md 直接获取无干扰的 YAML 与 Markdown。",
    },
    spec: "Vary: Accept · ?format=md",
    href: "/features?format=md",
  },
  {
    id: "llms-txt",
    category: "ai",
    title: {
      en: "Dynamic /llms.txt & OpenAPI 3.1",
      vi: "Tệp /llms.txt động & OpenAPI 3.1",
      zh: "动态 /llms.txt 与 OpenAPI 3.1",
    },
    summary: {
      en: "Always-current machine manifest listing public APIs, recent posts, and full agent schema.",
      vi: "Bản đồ máy luôn cập nhật danh sách API công khai, bài viết mới và lược đồ OpenAPI 3.1.",
      zh: "实时更新的机器发现文档，提供最新文章索引、公开接口与 OpenAPI 3.1 规范。",
    },
    spec: "GET /llms.txt · /api/agent/openapi.json",
    href: "/llms.txt",
  },
  {
    id: "agent-mcp",
    category: "ai",
    title: {
      en: "Scoped Agent REST API & MCP Server",
      vi: "Agent REST API phân quyền & MCP Server",
      zh: "细粒度 Agent API 与 MCP 服务",
    },
    summary: {
      en: "Manage notes, posts, media, tags, pages, prompts, and settings programmatically via Bearer tokens.",
      vi: "Quản lý ghi chú, bài viết, media, thẻ, trang hệ thống và prompt AI an toàn qua Bearer token.",
      zh: "通过最小权限 Bearer 令牌与原生 MCP 工具管理笔记、内容、媒体、标签与系统页面。",
    },
    spec: "GET /api/agent/help · packages/mcp",
    href: "/api/agent/help",
  },
  {
    id: "ai-writing-studio",
    category: "ai",
    title: {
      en: "AI Drafting, Improve & Custom Prompts",
      vi: "Trợ lý viết, Biên tập & Prompt tùy chỉnh",
      zh: "AI 起草、润色与可编辑提示词",
    },
    summary: {
      en: "Generate drafts, refine prose, translate across VI/EN/ZH, and tune system prompts from /dash/prompts.",
      vi: "Tạo bản nháp, trau chuốt câu chữ, dịch VI/EN/ZH và tùy biến system prompt ngay trong /dash/prompts.",
      zh: "支持草稿生成、文本润色、三语互译，并在 /dash/prompts 随时调整系统提示词。",
    },
    spec: "ai_prompts · translate · improve",
  },
  {
    id: "webmcp-ui",
    category: "ai",
    title: {
      en: "WebMCP Browser-Agent Ready UI",
      vi: "Giao diện sẵn sàng cho WebMCP Agent",
      zh: "WebMCP 浏览器 Agent 就绪界面",
    },
    summary: {
      en: "Controls built on @ui-sdk/svelte expose structured snapshot/query/act tools to browser agents.",
      vi: "Các thành phần @ui-sdk/svelte công bố bộ công cụ snapshot/query/act chuẩn cho browser agent.",
      zh: "基于 @ui-sdk/svelte 构建的交互组件通过 document.modelContext 暴露结构化操作能力。",
    },
    spec: "@ui-sdk/svelte/agent · WebMCP",
  },
  {
    id: "personal-os-now-shelf",
    category: "community",
    title: {
      en: "Living /now & /shelf Personal OS",
      vi: "Trang /now & /shelf sống động",
      zh: "动态 /now 与 /shelf 个人系统",
    },
    summary: {
      en: "Automatically combine #now notes with active books, papers, podcasts, and courses linked to your reflections.",
      vi: "Tự động ghép ghi chú #now với sách, bài báo, podcast và khóa học đang theo dõi cùng liên kết ghi chú.",
      zh: "自动聚合 #now 笔记与正在阅读的书籍、论文、播客及课程，并与笔记双向打通。",
    },
    spec: "/now · /shelf",
    href: "/shelf",
  },
  {
    id: "posse-syndication",
    category: "community",
    title: {
      en: "4-Channel POSSE Syndication",
      vi: "Đăng chéo POSSE 4 kênh",
      zh: "四渠道 POSSE 跨平台分发",
    },
    summary: {
      en: "Cross-post published entries with canonical URLs to 𝕏, Facebook Page, Zalo OA, and LinkedIn.",
      vi: "Đăng chéo bài xuất bản kèm liên kết gốc tới 𝕏, Facebook Page, Zalo OA và LinkedIn.",
      zh: "发布时一键携带规范链接同步至 𝕏、Facebook 主页、Zalo OA 与 LinkedIn。",
    },
    spec: "X · FB · Zalo OA · LinkedIn",
  },
  {
    id: "telegram-trust",
    category: "community",
    title: {
      en: "Telegram 1-Tap Moderation & Trust Score",
      vi: "Duyệt bình luận Telegram & Điểm tin cậy",
      zh: "Telegram 一键审核与信任体系",
    },
    summary: {
      en: "Approve, reject, or block reader comments directly inside Telegram; 3 approvals unlock instant posting.",
      vi: "Duyệt, từ chối hoặc chặn spam ngay trong Telegram; sau 3 bình luận hợp lệ độc giả được tự động duyệt.",
      zh: "在 Telegram 内直接批准、退回或拉黑评论；累计 3 条通过即自动晋升为受信任读者。",
    },
    spec: "POST /api/telegram/webhook",
  },
  {
    id: "command-palette",
    category: "infra",
    title: {
      en: "Global ⌘K Command Palette & Reader Hub",
      vi: "Bảng lệnh ⌘K toàn cục & Hồ sơ độc giả",
      zh: "全局 ⌘K 命令面板与读者中心",
    },
    summary: {
      en: "Hybrid search, instant theme/language switch, clipboard note capture, and reader comment history (/me).",
      vi: "Tìm kiếm lai, đổi giao diện/ngôn ngữ tức thì, lưu ghi chú clipboard và xem lịch sử bình luận (/me).",
      zh: "融合全站搜索、主题与语言切换、剪贴板记笔记及 /me 读者活动中心。",
    },
    spec: "⌘K / Ctrl+K · /me",
  },
  {
    id: "dynamic-og-pwa",
    category: "infra",
    title: {
      en: "Resvg Dynamic OG Cards & PWA Cache",
      vi: "Ảnh OG động Resvg & Bộ đệm PWA",
      zh: "Resvg 动态 OG 卡片与 PWA 缓存",
    },
    summary: {
      en: "Generates localized 1200×630 PNG social cards on demand plus Service Worker shell caching for instant startup.",
      vi: "Tự tạo ảnh chia sẻ xã hội 1200×630 theo ngôn ngữ cùng Service Worker giúp mở ứng dụng ghi chú tức thì.",
      zh: "按需渲染多语言 1200×630 社交预览图，并结合 Service Worker 实现 PWA 极速启动。",
    },
    spec: "/og/[slug].png · @resvg/resvg-js",
    href: "/og/features.png",
  },
]

export function computeTaskProgress(tasks: ReadonlyArray<{ done: boolean }>): {
  completed: number
  total: number
  percent: number
} {
  const total = tasks.length
  const completed = tasks.filter((task) => task.done).length
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100)
  return { completed, total, percent }
}

export function resolveTrustState(approvedCount: number): {
  approvedCount: number
  threshold: number
  isTrusted: boolean
  remaining: number
} {
  const threshold = 3
  const safeCount = Math.max(0, Math.floor(approvedCount))
  const isTrusted = safeCount >= threshold
  return {
    approvedCount: safeCount,
    threshold,
    isTrusted,
    remaining: Math.max(0, threshold - safeCount),
  }
}

export function buildPossePreview(
  channels: Record<PosseChannelId, boolean>,
  origin = "https://anh.pw",
): {
  activeChannels: PosseChannelId[]
  canonicalUrl: string
  payloadText: string
} {
  const order: PosseChannelId[] = ["x", "facebook", "zalo", "linkedin"]
  const activeChannels = order.filter((channel) => channels[channel])
  const canonicalUrl = `${origin.replace(/\/$/, "")}/posts/digital-desk`
  const payloadText =
    activeChannels.length > 0
      ? `Anatomy of a Personal Digital Desk — own your canonical words, syndicate cleanly.\n\n${canonicalUrl}`
      : `Canonical-only publish (no external syndication).\n\n${canonicalUrl}`
  return { activeChannels, canonicalUrl, payloadText }
}

export function resolveFallbackDemo(
  requestedLocale: Locale,
  availableLocales: readonly Locale[],
  primaryLocale: Locale = "vi",
): {
  resolvedLocale: Locale
  strategy: "native" | "fallback-en" | "primary"
} {
  if (availableLocales.includes(requestedLocale)) {
    return { resolvedLocale: requestedLocale, strategy: "native" }
  }
  if (requestedLocale !== "en" && availableLocales.includes("en")) {
    return { resolvedLocale: "en", strategy: "fallback-en" }
  }
  return { resolvedLocale: primaryLocale, strategy: "primary" }
}

export function filterCapabilities(
  items: readonly CapabilityItem[],
  category: CapabilityCategory,
  query: string,
  locale: Locale,
): CapabilityItem[] {
  const needle = query.trim().toLowerCase()
  return items.filter((item) => {
    if (category !== "all" && item.category !== category) return false
    if (!needle) return true
    const title = pickText(item.title, locale).toLowerCase()
    const summary = pickText(item.summary, locale).toLowerCase()
    const spec = item.spec.toLowerCase()
    return title.includes(needle) || summary.includes(needle) || spec.includes(needle)
  })
}
