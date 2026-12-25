import type { Locale } from "./locale"
import { MODULE_MESSAGES, type ModuleMessages } from "./modules"

interface CoreMessages {
  "site.title": string
  "site.description": string

  "nav.feed": string
  "nav.feed.desc": string
  "nav.links": string
  "nav.links.desc": string
  "nav.quotes": string
  "nav.quotes.desc": string
  "nav.tags": string
  "nav.tags.desc": string
  "nav.about": string
  "nav.about.desc": string
  "nav.features": string
  "nav.features.desc": string
  "nav.affiliate": string
  "nav.affiliate.desc": string
  "nav.legal": string
  "nav.legal.desc": string
  "nav.mainMenu": string
  "nav.openMenu": string
  "nav.closeMenu": string
  "nav.main": string
  "nav.login": string
  "nav.login.desc": string
  "nav.signOut": string
  "nav.signedInAs": string
  "nav.notes": string
  "nav.notes.desc": string
  "nav.dash": string
  "nav.dash.desc": string
  "nav.sectionExplore": string
  "nav.sectionDesk": string
  "nav.todayArchive": string

  "footer.tagline": string
  "footer.release": string
  "footer.releaseTitle": string

  "filter.all": string
  "filter.images": string
  "filter.articles": string
  "filter.links": string
  "filter.quotes": string
  "filter.code": string
  "filter.videos": string
  "filter.notes": string
  "filter.contentTypeAria": string

  "type.post": string
  "type.article": string
  "type.image": string
  "type.link": string
  "type.code": string
  "type.video": string
  "type.quote": string
  "type.note": string

  "feed.filteringBy": string
  "feed.clear": string
  "feed.loadError": string
  "feed.retry": string
  "feed.empty": string
  "feed.emptyTryClear": string
  "feed.endMarker": string

  "heatmap.activity": string
  "heatmap.less": string
  "heatmap.more": string
  "heatmap.post": string
  "heatmap.posts": string
  "heatmap.totalPosts": string
  "heatmap.cellAria": string

  "search.placeholder": string
  "search.label": string
  "search.noResults": string
  "search.pages": string
  "search.content": string
  "search.tags": string
  "search.dash": string
  "search.actions": string
  "search.myComments": string
  "search.myPosts": string
  "search.loading": string
  "search.signIn": string
  "search.adminLogin": string
  "search.switchLanguage": string
  "search.viewSite": string
  "search.themeToLight": string
  "search.themeToDark": string
  "search.themeToSystem": string

  "me.eyebrow": string
  "me.title": string
  "me.lede": string
  "me.postsHeading": string
  "me.postsEmpty": string
  "me.commentsHeading": string
  "me.commentsEmpty": string
  "me.commentCount": string
  "me.statusApproved": string
  "me.statusPending": string
  "me.statusSpam": string
  "me.viewActivity": string
  "me.latestComment": string

  "tag.cloudAria": string

  "comments.title": string
  "comments.empty": string
  "comments.trusted": string
  "comments.placeholder": string
  "comments.submit": string
  "comments.submitting": string
  "comments.loginPrompt": string
  "comments.loginWith": string
  "comments.commentingAs": string
  "comments.owner": string
  "comments.signOut": string
  "comments.pending": string
  "comments.published": string
  "comments.submitError": string
  "comments.networkError": string

  "theme.toggle": string
  "theme.light": string
  "theme.dark": string
  "theme.system": string

  "copy.label": string
  "copy.copied": string

  "lang.switcher": string

  "a11y.skipToContent": string

  "explore.eyebrow": string

  "about.eyebrow": string
  "about.title": string
  "about.lede": string
  "about.whatLivesHere": string
  "about.whatLivesHereBody1": string
  "about.whatLivesHereBody2": string
  "about.wip": string
  "about.wipBody": string
  "about.back": string

  "affiliate.eyebrow": string
  "affiliate.title": string
  "affiliate.lede": string
  "affiliate.what": string
  "affiliate.whatBody": string
  "affiliate.cost": string
  "affiliate.costBody": string
  "affiliate.independence": string
  "affiliate.independenceBody": string
  "affiliate.back": string

  "legal.eyebrow": string
  "legal.title": string
  "legal.lede": string
  "legal.site": string
  "legal.siteBody": string
  "legal.ownership": string
  "legal.ownershipBody": string
  "legal.comments": string
  "legal.commentsBody": string
  "legal.warranties": string
  "legal.warrantiesBody": string
  "legal.liability": string
  "legal.liabilityBody": string
  "legal.links": string
  "legal.linksBody1": string
  "legal.linksBody2": string
  "legal.changes": string
  "legal.changesBody": string
  "legal.contact": string
  "legal.contactBody1": string
  "legal.contactBody2": string
  "legal.back": string

  "tags.title": string
  "tags.lede": string
  "tags.empty": string
  "tags.allTagsAria": string
  "tags.item": string
  "tags.items": string

  "error404.title": string
  "error404.description": string
  "error404.heading": string
  "error404.body": string
  "error404.back": string

  "error500.title": string
  "error500.description": string
  "error500.heading": string
  "error500.body": string
  "error500.back": string

  "daily.eyebrow": string
  "daily.empty": string
  "daily.description": string

  "post.preview": string
  "post.previewMode": string
  "post.unlistedBanner": string
  "post.protectedBanner": string
  "post.protectedAdminUnlocked": string
  "post.protectedUnlocked": string
  "post.protectedTitle": string
  "post.protectedDesc": string
  "post.protectedPlaceholder": string
  "post.protectedIncorrect": string
  "post.protectedEmpty": string
  "post.protectedTooMany": string
  "post.unlock": string
  "post.availableIn": string
  "post.readIn": string
  "post.articleLanguage": string
  "post.backToFeed": string
  "post.edit": string
  "post.share": string
  "post.shareSuccess": string
  "quote.notes": string

  "note.protectedBadge": string
  "note.privateBadge": string
  "note.defaultTitle": string

  "auth.title": string
  "auth.description": string
  "auth.heading": string
  "auth.lede": string
  "auth.notConfigured": string
  "auth.expectedRedirect": string
  "auth.signIn": string
  "auth.backToSite": string

  "home.bioTagline": string
  "home.sidebarToggle": string
  "home.collections": string
  "home.viewStream": string
  "home.viewFilms": string
  "home.viewNotes": string
  "home.viewPlayground": string
  "home.colsLabel": string
  "home.colsAuto": string
  "home.searchPlaceholder": string
  "home.surpriseMe": string
  "home.shareView": string
  "home.shareLink": string
  "home.copyQuickLink": string
  "home.copySharedView": string
  "home.copyCanonicalLink": string
  "home.copyQuote": string
  "home.copyNote": string
  "home.copyExternal": string
  "home.activityShow": string
  "home.activityHide": string
  "home.spotlightShow": string
  "home.spotlightHide": string
  "home.featuredFilm": string
  "home.quoteSpark": string
  "home.shuffle": string
  "home.playgroundSpot": string
  "home.openPlayground": string
  "home.watchFilm": string
  "home.quickRead": string
  "home.openFullPage": string
  "home.prevItem": string
  "home.nextItem": string
  "home.closeDrawer": string
  "home.protectedNote": string
  "home.commentsCount": string
  "home.minRead": string
  "home.filmsSubtitle": string
  "home.allModels": string
  "home.director": string
  "home.notesSubtitle": string
  "home.notesEmpty": string
  "home.pinned": string
  "home.playgroundTitle": string
  "home.playgroundSubtitle": string
  "home.quoteStudio": string
  "home.quoteThemePaper": string
  "home.quoteThemeInk": string
  "home.quoteThemeCoral": string
  "home.serendipityTitle": string
  "home.serendipityDesc": string
  "home.rollGem": string
  "home.projectsTitle": string
  "home.projectVietCoTuongDesc": string
  "home.projectAnhPwTitle": string
  "home.projectAnhPwDesc": string
  "home.visit": string
  "home.interactive": string
  "home.colophon": string
  "home.shortcuts": string
  "home.filterTags": string
  "home.noMatchingTags": string
  "home.loadingItem": string
  "home.itemNotFound": string

  "toast.copiedPageLink": string
  "toast.copiedSiteLink": string
  "toast.copiedPostLink": string
  "toast.copiedNoteLink": string
  "toast.copiedQuoteLink": string
  "toast.copiedQuoteText": string
  "toast.copiedExternalLink": string
  "toast.copiedFilmLink": string
  "toast.copiedQuickLink": string
  "toast.copiedSharedView": string
  "toast.copiedFullPageLink": string
  "toast.copiedNoteText": string
  "toast.copiedTitleAndLink": string
  "toast.copiedProjectLink": string

  "life.navLabel": string
  "life.title": string
  "life.loading": string
  "life.eyebrow": string
  "life.setupTitle": string
  "life.settingsTitle": string
  "life.setupSub": string
  "life.close": string
  "life.birthDate": string
  "life.expectedLifespan": string
  "life.defaultZoom": string
  "life.zoomYearsOption": string
  "life.zoomMonthsOption": string
  "life.zoomWeeksOption": string
  "life.mottoLabel": string
  "life.mottoPlaceholder": string
  "life.saving": string
  "life.saveChanges": string
  "life.createCalendar": string
  "life.exportSvg": string
  "life.exportPng": string
  "life.settings": string
  "life.lived": string
  "life.ahead": string
  "life.yearsLeft": string
  "life.currentAge": string
  "life.ofYears": string
  "life.weeks": string
  "life.days": string
  "life.remaining": string
  "life.storyAndBucket": string
  "life.chaptersCount": string
  "life.peopleCount": string
  "life.tabGrid": string
  "life.tabStory": string
  "life.tabBucket": string
  "life.tabPeople": string
  "life.zoomYears": string
  "life.zoomMonths": string
  "life.zoomWeeks": string
  "life.zoomDays": string
  "life.crumbLife": string
  "life.ageLabel": string
  "life.heatToggle": string
  "life.addMilestoneBtn": string
  "life.pinMilestoneTitle": string
  "life.cancel": string
  "life.milestonePlaceholder": string
  "life.pin": string
  "life.legendPast": string
  "life.legendPresent": string
  "life.legendFuture": string
  "life.legendMilestone": string
  "life.legendActivity": string
  "life.hintYears": string
  "life.hintMonths": string
  "life.hintWeeks": string
  "life.hintDays": string
  "life.modeAll": string
  "life.modeFocusedYear": string
  "life.modeFocusedMonth": string
  "life.prev": string
  "life.next": string
  "life.jumpToday": string
  "life.zoomIntoMonths": string
  "life.zoomIntoDays": string
  "life.notesCount": string
  "life.openJournal": string
  "life.chaptersHeading": string
  "life.milestonesHeading": string
  "life.pinHere": string
  "life.noMilestonesPeriod": string
  "life.journalHeading": string
  "life.goalsHeading": string
  "life.chaptersDesc": string
  "life.chapterTitlePlaceholder": string
  "life.start": string
  "life.endBlankOngoing": string
  "life.chapterDescPlaceholder": string
  "life.addChapter": string
  "life.updateChapter": string
  "life.noChapters": string
  "life.present": string
  "life.edit": string
  "life.delete": string
  "life.milestonesDesc": string
  "life.milestoneTitlePlaceholder": string
  "life.date": string
  "life.category": string
  "life.notePlaceholder": string
  "life.pinMilestone": string
  "life.updateMilestone": string
  "life.noMilestones": string
  "life.bucketTitle": string
  "life.bucketDesc": string
  "life.openActiveGoals": string
  "life.bucketPlaceholder": string
  "life.add": string
  "life.adding": string
  "life.all": string
  "life.noBucketItems": string
  "life.completedOn": string
  "life.peopleTitle": string
  "life.peopleDesc": string
  "life.managePeople": string
  "life.allCircles": string
  "life.assumedLifespan": string
  "life.noPeople": string
  "life.goPeopleHub": string
  "life.yearsLeftLabel": string
  "life.weeksLeftLabel": string
  "life.visitsLabel": string
  "life.statePast": string
  "life.stateCurrent": string
  "life.stateFuture": string
  "life.dayOfLife": string
  "life.beforeBirth": string
  "life.weekOfLife": string
  "life.monthOfLife": string
  "life.catPersonal": string
  "life.catEducation": string
  "life.catCareer": string
  "life.catFamily": string
  "life.catTravel": string
  "life.catHealth": string
  "life.catCreative": string

  "lunar.navLabel": string
  "lunar.openAria": string
  "lunar.openTitle": string
  "lunar.toggleDatesTitle": string
  "lunar.title": string
  "lunar.tzBadge": string
  "lunar.closeAria": string
  "lunar.closeTitle": string
  "lunar.conversionDirectionAria": string
  "lunar.modeSolarToLunar": string
  "lunar.modeLunarToSolar": string
  "lunar.solarDate": string
  "lunar.stepDateAria": string
  "lunar.prevDay": string
  "lunar.prev": string
  "lunar.today": string
  "lunar.next": string
  "lunar.nextDay": string
  "lunar.lunarDay": string
  "lunar.lunarMonth": string
  "lunar.lunarYear": string
  "lunar.dayOption": string
  "lunar.dayOptionNamed": string
  "lunar.dayOptionNamedShort": string
  "lunar.monthOption": string
  "lunar.yearValue": string
  "lunar.decadeRange": string
  "lunar.pickDecade": string
  "lunar.pickYear": string
  "lunar.backToDecades": string
  "lunar.leapMonth": string
  "lunar.leapHint": string
  "lunar.noLeapHint": string
  "lunar.yearRangeError": string
  "lunar.shortMonthError": string
  "lunar.invalidDate": string
  "lunar.chooseDay29": string
  "lunar.almanacAria": string
  "lunar.solarEyebrow": string
  "lunar.lunarEyebrow": string
  "lunar.lunarAbbr": string
  "lunar.leapTag": string
  "lunar.mung1": string
  "lunar.ram": string
  "lunar.monthFull": string
  "lunar.monthShort": string
  "lunar.yearOf": string
  "lunar.dayCanChi": string
  "lunar.monthCanChi": string
  "lunar.tietKhi": string
  "lunar.sunrise": string
  "lunar.sunset": string
  "lunar.sunPlace": string
  "lunar.hoangDao": string
  "lunar.upcomingAria": string
  "lunar.upcomingHeading": string
  "lunar.nextYearsAria": string
  "lunar.nextYearsHeading": string
  "lunar.selectValidDate": string
  "lunar.weekend": string
  "lunar.adjustedDay": string
  "lunar.jumpCalendarTitle": string
  "lunar.openInCalendarAria": string
  "lunar.calJump": string
  "lunar.openInCalendar": string
  "lunar.openInTimeline": string
  "lunar.createNote": string
  "lunar.tomorrow": string
  "lunar.yesterday": string
  "lunar.inDays": string
  "lunar.daysAgo": string
  "lunar.inDaysShort": string
  "lunar.month1": string
  "lunar.month12": string
  "lunar.monthN": string
  "lunar.monthLeap": string
  "lunar.mung1Of": string
  "lunar.ramOf": string
  "lunar.holidayTet1": string
  "lunar.holidayTet2": string
  "lunar.holidayTet3": string
  "lunar.holidayLantern": string
  "lunar.holidayColdFood": string
  "lunar.holidayHungKings": string
  "lunar.holidayVesak": string
  "lunar.holidayDoanNgo": string
  "lunar.holidayVuLan": string
  "lunar.holidayMidAutumn": string
  "lunar.holidayKitchenGods": string
  "lunar.holidayGiaoThua": string

  "quick.navLabel": string
  "quick.openAria": string
  "quick.openTitle": string
  "quick.title": string
  "quick.subtitle": string
  "quick.closeAria": string
  "quick.closeTitle": string
  "quick.now": string
  "quick.deepseek": string
  "quick.peak": string
  "quick.offpeak": string
  "quick.endsIn": string
  "quick.startsIn": string
  "quick.reasonPeak": string
  "quick.reasonWeekend": string
  "quick.reasonHoliday": string
  "quick.reasonHolidayGeneric": string
  "quick.reasonOutside": string
  "quick.todayWindows": string
  "quick.noPeakToday": string
  "quick.beijingNow": string
  "quick.unverified": string
  "quick.flash": string
  "quick.pro": string
  "quick.perMillion": string
  "quick.cacheHit": string
  "quick.cacheMiss": string
  "quick.output": string
  "quick.pricingLink": string
  "quick.comingUp": string
  "quick.comingUpEmpty": string
  "quick.comingUpLoading": string
  "quick.notes": string
  "quick.notesTotal": string
  "quick.pinned": string
  "quick.tasks": string
  "quick.trash": string
  "quick.openLunar": string
  "quick.openPeople": string
  "quick.moreComing": string
  "quick.today": string
  "quick.tomorrow": string
  "quick.until": string
  "quick.customize": string
  "quick.done": string
  "quick.addWidgets": string
  "quick.allShown": string
  "quick.reset": string
  "quick.emptyBoard": string
  "quick.removeWidget": string
  "quick.moveWidget": string
  "quick.moved": string
  "quick.sizeOf": string
  "quick.size.small": string
  "quick.size.wide": string
  "quick.size.tall": string
  "quick.size.large": string
  "quick.widget.clock": string
  "quick.widget.lunar": string
  "quick.widget.deepseek": string
  "quick.widget.upcoming": string
  "quick.widget.capture": string
  "quick.widget.tasks": string
  "quick.widget.goals": string
  "quick.widget.pinned": string
  "quick.widget.stats": string
  "quick.widget.spaces": string
  "quick.open": string
  "quick.capturePlaceholder": string
  "quick.captureSave": string
  "quick.captureSaved": string
  "quick.captureFailed": string
  "quick.tasksEmpty": string
  "quick.goalsEmpty": string
  "quick.pinnedEmpty": string
  "quick.spacesEmpty": string
  "quick.loading": string
  "quick.loadFailed": string
  "quick.retry": string
  "quick.goodHours": string
  "quick.inDays": string
  "quick.holiday.newYear": string
  "quick.holiday.springFestival": string
  "quick.holiday.qingming": string
  "quick.holiday.laborDay": string
  "quick.holiday.dragonBoat": string
  "quick.holiday.midAutumn": string
  "quick.holiday.nationalDay": string

  // Public home redesign: intro, stream states, footer
  "nav.now": string
  "nav.shelf": string
  "nav.ask": string
  "nav.rss": string
  "footer.sectionSite": string
  "footer.sectionMore": string
  "footer.backToTop": string
  "home.introTitle": string
  "home.introLede": string
  "home.introLede.code": string
  "home.introLede.notes": string
  "home.introLede.films": string
  "home.waysLabel": string
  "home.feedHint": string
  "home.pulseLabel": string
  "home.pulseTotal": string
  "home.pulseLatest": string
  "home.pulseWeek": string
  "home.featuredTitle": string
  "home.allFilms": string
  "home.calendar": string
  "home.calendarHint": string
  "home.allTags": string
  "home.noTagsYet": string
  "home.clearAll": string
  "home.browseAll": string
  "home.emptyFilteredTitle": string
  "home.emptyFilteredBody": string
  "home.emptyTypeTitle": string
  "home.emptyTypeBody": string
  "home.emptyAllTitle": string
  "home.emptyAllBody": string
  "home.endOfFeed": string
  "home.backToTop": string
  "home.typeDesc.post": string
  "home.typeDesc.article": string
  "home.typeDesc.image": string
  "home.typeDesc.code": string
  "home.typeDesc.video": string
}

const en: CoreMessages = {
  "site.title": "anh.pw — Brian Cao",
  "site.description":
    "Personal notebook, thoughts, images, and links from Brian Cao (Cao Hồng Anh).",

  "nav.feed": "Feed",
  "nav.feed.desc": "Notes, essays, media & daily thoughts",
  "nav.links": "Links",
  "nav.links.desc": "Curated web bookmarks",
  "nav.quotes": "Quotes",
  "nav.quotes.desc": "Lines worth keeping",
  "nav.tags": "Tags",
  "nav.tags.desc": "Topics across the archive",
  "nav.about": "About",
  "nav.about.desc": "Brian & this digital desk",
  "nav.features": "Features",
  "nav.features.desc": "Interactive tour of how anh.pw works",
  "nav.affiliate": "Affiliate",
  "nav.affiliate.desc": "How referral links work",
  "nav.legal": "Legal",
  "nav.legal.desc": "Terms & content notes",
  "nav.mainMenu": "Main menu",
  "nav.openMenu": "Open menu",
  "nav.closeMenu": "Close menu",
  "nav.main": "Main",
  "nav.login": "Login",
  "nav.login.desc": "Sign in to admin desk",
  "nav.signOut": "Sign out",
  "nav.signedInAs": "Signed in as",
  "nav.notes": "Notes",
  "nav.notes.desc": "Quick memos & scratchpad",
  "nav.dash": "Dashboard",
  "nav.dash.desc": "Posts, media & settings",
  "nav.sectionExplore": "Explore",
  "nav.sectionDesk": "Desk & Info",
  "nav.todayArchive": "Today",

  "footer.tagline": "Brian Cao’s Online Corner",
  "footer.release": "Release",
  "footer.releaseTitle": "Deployed release",

  "filter.all": "All",
  "filter.images": "Images",
  "filter.articles": "Articles",
  "filter.links": "Links",
  "filter.quotes": "Quotes",
  "filter.code": "Code",
  "filter.videos": "Videos",
  "filter.notes": "Notes",
  "filter.contentTypeAria": "Content type filter",

  "type.post": "Post",
  "type.article": "Article",
  "type.image": "Image",
  "type.link": "Link",
  "type.code": "Code",
  "type.video": "Video",
  "type.quote": "Quote",
  "type.note": "Note",

  "feed.filteringBy": "Filtering by:",
  "feed.clear": "Clear",
  "feed.loadError": "Could not load feed. Please try again.",
  "feed.retry": "Retry",
  "feed.empty": "No posts yet.",
  "feed.emptyTryClear": " Try clearing the filter?",
  "feed.endMarker": "— That's all —",

  "heatmap.activity": "Activity",
  "heatmap.less": "Less",
  "heatmap.more": "More",
  "heatmap.post": "post",
  "heatmap.posts": "posts",
  "heatmap.totalPosts": "{count} posts",
  "heatmap.cellAria": "{date}: {count} posts",

  "search.placeholder": "Search title, body, tags…",
  "search.label": "Search",
  "search.noResults": "No results",
  "search.pages": "Pages",
  "search.content": "Content",
  "search.tags": "Tags",
  "search.dash": "Dashboard",
  "search.actions": "Actions",
  "search.myComments": "My comments",
  "search.myPosts": "Posts I commented on",
  "search.loading": "Searching…",
  "search.signIn": "Sign in",
  "search.adminLogin": "Admin login",
  "search.switchLanguage": "Switch language to {lang}",
  "search.viewSite": "View site",
  "search.themeToLight": "Switch to light theme",
  "search.themeToDark": "Switch to dark theme",
  "search.themeToSystem": "Follow system theme",

  "me.eyebrow": "You",
  "me.title": "My activity",
  "me.lede": "Comments and posts you’ve joined as {name}.",
  "me.postsHeading": "Posts you’ve commented on",
  "me.postsEmpty": "You haven’t commented on any posts yet.",
  "me.commentsHeading": "Your comments",
  "me.commentsEmpty": "No comments yet.",
  "me.commentCount": "{count} comments",
  "me.statusApproved": "Published",
  "me.statusPending": "Pending",
  "me.statusSpam": "Removed",
  "me.viewActivity": "View my activity",
  "me.latestComment": "Latest comment",

  "tag.cloudAria": "Tag cloud",

  "comments.title": "Comments",
  "comments.empty": "No comments yet. Be the first!",
  "comments.trusted": "Trusted",
  "comments.placeholder": "Write a comment…",
  "comments.submit": "Post comment",
  "comments.submitting": "Posting…",
  "comments.loginPrompt": "Sign in to comment:",
  "comments.loginWith": "Continue with",
  "comments.commentingAs": "Commenting as",
  "comments.owner": "Owner",
  "comments.signOut": "Sign out",
  "comments.pending": "Thanks! Your comment is awaiting moderation.",
  "comments.published": "Comment published!",
  "comments.submitError": "Failed to submit comment.",
  "comments.networkError": "Network error. Please try again.",

  "theme.toggle": "Toggle theme",
  "theme.light": "light",
  "theme.dark": "dark",
  "theme.system": "system",

  "copy.label": "Copy link",
  "copy.copied": "Copied",

  "lang.switcher": "Language",

  "a11y.skipToContent": "Skip to main content",

  "explore.eyebrow": "Explore the archive",

  "about.eyebrow": "A personal archive",
  "about.title": "About anh.pw",
  "about.lede":
    "This is the personal site and notebook of Cao Hồng Anh, also known as Brian Cao. It is a place for short notes, longer essays, images, links, code, and things worth keeping.",
  "about.whatLivesHere": "What lives here",
  "about.whatLivesHereBody1":
    "Everything is collected in one chronological archive. Use the feed to browse recent entries, or use ",
  "about.whatLivesHereBody2": " to follow a recurring thread through the years.",
  "about.wip": "A work in progress",
  "about.wipBody":
    "anh.pw is self-hosted and deliberately small. The site changes as the ideas, tools, and experiments behind it change too.",
  "about.back": "← Back to the feed",

  "affiliate.eyebrow": "Disclosure",
  "affiliate.title": "Affiliate links",
  "affiliate.lede":
    "Some links on this site are affiliate links. This page explains what that means, and what it does not.",
  "affiliate.what": "What affiliate links are",
  "affiliate.whatBody":
    "An affiliate link is a normal link with a tracking code. If you click one and later buy something, the company may pay me a small commission. I only share things I would recommend anyway.",
  "affiliate.cost": "What it costs you",
  "affiliate.costBody":
    "Using an affiliate link does not cost you extra. The price you see is the same whether you use my link or go directly. The commission comes from the company, not from an added fee on your purchase.",
  "affiliate.independence": "Independence",
  "affiliate.independenceBody":
    "Affiliate income helps keep anh.pw running, but it does not buy my opinion. I will not recommend something solely because it pays a commission. If you prefer not to use affiliate links, you can always search for the product or page yourself.",
  "affiliate.back": "← Back to the feed",

  "legal.eyebrow": "Terms",
  "legal.title": "Terms of Service",
  "legal.lede": "Simple terms for using anh.pw — Brian Cao's personal site and notebook.",
  "legal.site": "What this site is",
  "legal.siteBody":
    "anh.pw is the personal website and notebook of Brian Cao (Cao Hồng Anh). It shares notes, essays, images, links, code, and other things worth keeping. It is not a company product or commercial service.",
  "legal.ownership": "Content ownership",
  "legal.ownershipBody":
    "Unless otherwise noted, content on this site belongs to Brian Cao. You may link to it and quote short excerpts with credit. Please do not republish substantial parts without permission.",
  "legal.comments": "Comments and user content",
  "legal.commentsBody":
    "If you leave a comment or other content, you are responsible for what you post. Do not submit anything unlawful, harmful, or that infringes others' rights. I may moderate, edit, or remove comments at my discretion.",
  "legal.warranties": "No warranties",
  "legal.warrantiesBody":
    "This site is provided as-is, for personal sharing. I do not promise that it will always be available, complete, accurate, or free of errors. Use it at your own judgment.",
  "legal.liability": "Limitation of liability",
  "legal.liabilityBody":
    "To the extent allowed by law, Brian Cao is not liable for any loss or damage arising from your use of this site, its content, or links to other sites. This is a personal blog, not professional advice.",
  "legal.links": "External and affiliate links",
  "legal.linksBody1":
    "Links to other websites are provided for convenience. I am not responsible for their content or policies. Some links may be affiliate links — see the ",
  "legal.linksBody2": " page for details.",
  "legal.changes": "Changes to these terms",
  "legal.changesBody":
    "I may update these terms from time to time. The version on this page is the current one. Continued use of the site after changes means you accept the updated terms.",
  "legal.contact": "Questions",
  "legal.contactBody1": "If you have questions about these terms, see the ",
  "legal.contactBody2": " page or reach out through the site.",
  "legal.back": "← Back to the feed",

  "tags.title": "Tags",
  "tags.lede": "Browse the ideas, places, and projects that recur across the site.",
  "tags.empty": "No tags yet. They will appear here as the archive grows.",
  "tags.allTagsAria": "All tags",
  "tags.item": "item",
  "tags.items": "items",

  "error404.title": "Not found — anh.pw",
  "error404.description": "The page you are looking for does not exist on anh.pw.",
  "error404.heading": "Not found",
  "error404.body": "This page does not exist or may have been moved.",
  "error404.back": "← Back to home",

  "error500.title": "Server error — anh.pw",
  "error500.description": "A server error occurred. Please try again later.",
  "error500.heading": "Server error",
  "error500.body": "Sorry, something went wrong. Please try again in a moment.",
  "error500.back": "← Back to home",

  "daily.eyebrow": "Daily archive",
  "daily.empty": "Nothing published on this day.",
  "daily.description": "Content published on {date}",

  "post.preview": "Preview — this {status} is not visible to the public.",
  "post.previewMode": "Preview Mode ({status})",
  "post.unlistedBanner":
    "Unlisted Post — Only people with this link can view. Excluded from public feeds.",
  "post.protectedBanner": "Protected Post",
  "post.protectedAdminUnlocked": "Unlocked (Admin Access)",
  "post.protectedUnlocked": "Content unlocked.",
  "post.protectedTitle": "This post is password protected",
  "post.protectedDesc": "Enter the password to view this content.",
  "post.protectedPlaceholder": "Enter password…",
  "post.protectedIncorrect": "Incorrect password. Please try again.",
  "post.protectedEmpty": "Please enter the password.",
  "post.protectedTooMany": "Too many attempts. Please try again in {minutes} min.",
  "post.unlock": "Unlock",
  "post.availableIn": "Available languages",
  "post.readIn": "Read in:",
  "post.articleLanguage": "Article Language",
  "post.backToFeed": "← Back to feed",
  "post.edit": "Edit post",
  "post.share": "Share article",
  "post.shareSuccess": "Copied page link!",
  "quote.notes": "Notes & context",

  "note.protectedBadge": "Protected",
  "note.privateBadge": "Private",
  "note.defaultTitle": "Note",

  "auth.title": "Sign In — anh.pw",
  "auth.description": "Admin sign in",
  "auth.heading": "Admin Sign In",
  "auth.lede": "Sign in to manage your site.",
  "auth.notConfigured": "Sign-in is not configured.",
  "auth.expectedRedirect": "Expected redirect URI:",
  "auth.signIn": "Sign in",
  "auth.backToSite": "← Back to site",

  "home.bioTagline":
    "Builder, note-taker & AI cinema curator. Not famous yet — just shipping fun things.",
  "home.sidebarToggle": "Toggle sidebar",
  "home.collections": "Spaces",
  "home.viewStream": "All Stream",
  "home.viewFilms": "AI Films",
  "home.viewNotes": "Public Notes",
  "home.viewPlayground": "Playground",
  "home.colsLabel": "Columns",
  "home.colsAuto": "Auto",
  "home.searchPlaceholder": "Filter feed, links, quotes…",
  "home.surpriseMe": "Surprise me",
  "home.shareView": "Share view",
  "home.shareLink": "Copy link",
  "home.copyQuickLink": "Copy drawer link",
  "home.copySharedView": "Copy standalone SharedView",
  "home.copyCanonicalLink": "Copy full page link",
  "home.copyQuote": "Copy quote text",
  "home.copyNote": "Copy note",
  "home.copyExternal": "Copy external URL",
  "home.activityShow": "Show calendar",
  "home.activityHide": "Hide calendar",
  "home.spotlightShow": "Show spotlight",
  "home.spotlightHide": "Hide spotlight",
  "home.featuredFilm": "Featured AI Film",
  "home.quoteSpark": "Quote Spark",
  "home.shuffle": "Shuffle",
  "home.playgroundSpot": "Interactive Corner",
  "home.openPlayground": "Open Playground →",
  "home.watchFilm": "Watch film",
  "home.quickRead": "Quick read",
  "home.openFullPage": "Open full page",
  "home.prevItem": "Prev",
  "home.nextItem": "Next",
  "home.closeDrawer": "Close",
  "home.protectedNote": "This item is password-protected. Open the full page to unlock it.",
  "home.commentsCount": "{count} comments",
  "home.minRead": "{min} min read",
  "home.filmsSubtitle":
    "A curated collection of cool AI short films shared from YouTube, Facebook, and across the web.",
  "home.allModels": "All films",
  "home.director": "Source",
  "home.notesSubtitle": "Quick fleeting notes and digital garden sparks shared publicly.",
  "home.notesEmpty": "No public notes shared yet. Check back soon!",
  "home.pinned": "Pinned",
  "home.playgroundTitle": "Playground & Labs",
  "home.playgroundSubtitle":
    "Interactive toys, quote card studio, and side projects built by Brian.",
  "home.quoteStudio": "Shareable Quote Studio",
  "home.quoteThemePaper": "Paper",
  "home.quoteThemeInk": "Ink",
  "home.quoteThemeCoral": "Coral",
  "home.serendipityTitle": "Serendipity Picker",
  "home.serendipityDesc":
    "Bored? Roll the dice to uncover a random note, link, quote, or AI short film.",
  "home.rollGem": "Roll a random gem",
  "home.projectsTitle": "Side Projects & Links",
  "home.projectVietCoTuongDesc":
    "Playable online Xiangqi platform with shareable & embeddable boards.",
  "home.projectAnhPwTitle": "anh.pw Digital Corner",
  "home.projectAnhPwDesc":
    "Self-hosted Astro + Svelte 5 + Postgres workspace for writing, notes, and AI cinema.",
  "home.visit": "Visit ↗",
  "home.interactive": "Interactive",
  "home.colophon": "Colophon & Shortcuts",
  "home.shortcuts": "Shortcuts",
  "home.filterTags": "Filter tags…",
  "home.noMatchingTags": "No matching tags",
  "home.loadingItem": "Loading…",
  "home.itemNotFound": "Could not load this item.",

  "toast.copiedPageLink": "Copied page link!",
  "toast.copiedSiteLink": "Copied homepage link!",
  "toast.copiedPostLink": "Copied post link!",
  "toast.copiedNoteLink": "Copied note link!",
  "toast.copiedQuoteLink": "Copied quote link!",
  "toast.copiedQuoteText": "Copied quote text!",
  "toast.copiedExternalLink": "Copied external URL!",
  "toast.copiedFilmLink": "Copied AI film link!",
  "toast.copiedQuickLink": "Copied quick-read link!",
  "toast.copiedSharedView": "Copied SharedView link!",
  "toast.copiedFullPageLink": "Copied full page link!",
  "toast.copiedNoteText": "Copied note content!",
  "toast.copiedTitleAndLink": "Copied title & page link!",
  "toast.copiedProjectLink": "Copied project link!",

  "life.navLabel": "Life",
  "life.title": "Life Calendar",
  "life.loading": "Loading Life Calendar…",
  "life.eyebrow": "Memento Mori · Personal OS",
  "life.setupTitle": "Set Up Your Life Calendar",
  "life.settingsTitle": "Life Calendar Settings",
  "life.setupSub":
    "Visualize your lifespan as a living matrix of years, months, weeks, and days — connected to your notes, journal, goals, and people.",
  "life.close": "Close",
  "life.birthDate": "Birth Date",
  "life.expectedLifespan": "Expected Lifespan (years)",
  "life.defaultZoom": "Default Zoom Level",
  "life.zoomYearsOption": "Years ({count} blocks)",
  "life.zoomMonthsOption": "Months ({count} blocks)",
  "life.zoomWeeksOption": "Weeks (~{count} blocks)",
  "life.mottoLabel": "Personal Motto (optional)",
  "life.mottoPlaceholder": "e.g. Four thousand weeks — spend them deliberately.",
  "life.saving": "Saving…",
  "life.saveChanges": "Save Changes",
  "life.createCalendar": "Create My Life Calendar",
  "life.exportSvg": "Export SVG",
  "life.exportPng": "Export PNG",
  "life.settings": "Settings",
  "life.lived": "lived",
  "life.ahead": "ahead",
  "life.yearsLeft": "{count}y left",
  "life.currentAge": "Current Age",
  "life.ofYears": "of {count} years",
  "life.weeks": "Weeks",
  "life.days": "Days",
  "life.remaining": "{count} remaining",
  "life.storyAndBucket": "Story & Bucket List",
  "life.chaptersCount": "{count} chapters",
  "life.peopleCount": "{count} people",
  "life.tabGrid": "Life Grid",
  "life.tabStory": "Chapters & Milestones",
  "life.tabBucket": "Bucket List",
  "life.tabPeople": "People Timeline",
  "life.zoomYears": "Years ({count})",
  "life.zoomMonths": "Months ({count})",
  "life.zoomWeeks": "Weeks ({count})",
  "life.zoomDays": "Days ({count})",
  "life.crumbLife": "Life ({count}y)",
  "life.ageLabel": "Age {age}",
  "life.heatToggle": "Notes & Journal Heat",
  "life.addMilestoneBtn": "+ Milestone",
  "life.pinMilestoneTitle": "Pin a Life Milestone",
  "life.cancel": "Cancel",
  "life.milestonePlaceholder": "e.g. Graduated university, First product launch…",
  "life.pin": "Pin",
  "life.legendPast": "Past",
  "life.legendPresent": "Present",
  "life.legendFuture": "Future",
  "life.legendMilestone": "Milestone",
  "life.legendActivity": "Notes / Journal",
  "life.hintYears": "Click any year to inspect · Double-click to zoom into its 12 months.",
  "life.hintMonths":
    "Each block = 1 month of life. Hover to preview, click to inspect, double-click to zoom into that month's days.",
  "life.hintWeeks":
    "Each row = 1 year of age (52 weeks). Hover to preview, click to inspect, double-click to zoom into that month's days.",
  "life.hintDays":
    "Every single day of your lifespan. Hover to preview, click to inspect, double-click to open that month.",
  "life.modeAll": "Full Life ({count})",
  "life.modeFocusedYear": "Focused Year (12)",
  "life.modeFocusedMonth": "Focused Month",
  "life.prev": "← Prev",
  "life.next": "Next →",
  "life.jumpToday": "Jump to Today",
  "life.zoomIntoMonths": "Zoom into Months →",
  "life.zoomIntoDays": "Zoom into Days →",
  "life.notesCount": "Notes ({count})",
  "life.openJournal": "Open Journal",
  "life.chaptersHeading": "Life Chapters",
  "life.milestonesHeading": "Milestones ({count})",
  "life.pinHere": "+ Pin here",
  "life.noMilestonesPeriod": "No milestones pinned in this period.",
  "life.journalHeading": "Journal Reflections",
  "life.goalsHeading": "Goals in this Period",
  "life.chaptersDesc":
    "Color-code eras of your life across the grid (e.g. Childhood, University, Startup).",
  "life.chapterTitlePlaceholder": "Chapter title (e.g. University, Saigon Era)",
  "life.start": "Start",
  "life.endBlankOngoing": "End (blank = ongoing)",
  "life.chapterDescPlaceholder": "Short description (optional)",
  "life.addChapter": "Add Chapter",
  "life.updateChapter": "Update Chapter",
  "life.noChapters": "No chapters yet. Add your first life era above.",
  "life.present": "Present",
  "life.edit": "Edit",
  "life.delete": "Delete",
  "life.milestonesDesc": "Pin defining dates — they appear as gold stars on your Life Grid.",
  "life.milestoneTitlePlaceholder": "Milestone title",
  "life.date": "Date",
  "life.category": "Category",
  "life.notePlaceholder": "Reflection or note (optional)",
  "life.pinMilestone": "Pin Milestone",
  "life.updateMilestone": "Update Milestone",
  "life.noMilestones": "No milestones pinned yet.",
  "life.bucketTitle": "Life Bucket List",
  "life.bucketDesc":
    "Things to experience before your blocks run out. Checking an item off automatically pins it to your Life Grid.",
  "life.openActiveGoals": "Open Active Goals →",
  "life.bucketPlaceholder": "e.g. See the Northern Lights, Write a book, Hike the Dolomites…",
  "life.add": "Add",
  "life.adding": "Adding…",
  "life.all": "All",
  "life.noBucketItems": "No bucket list items in this category yet.",
  "life.completedOn": "Completed {date}",
  "life.peopleTitle": "People Timeline",
  "life.peopleDesc":
    "Estimated time and visits remaining with loved ones, calculated automatically from birth years & contact cadence in your People hub.",
  "life.managePeople": "Manage People →",
  "life.allCircles": "All circles",
  "life.assumedLifespan": "Assumed lifespan:",
  "life.noPeople":
    "No people with a birth year found in this circle yet. Add a birth year to anyone in your People hub to see remaining years, weeks, and visits here.",
  "life.goPeopleHub": "Go to People Hub",
  "life.yearsLeftLabel": "years left",
  "life.weeksLeftLabel": "weeks left",
  "life.visitsLabel": "visits (every {days}d)",
  "life.statePast": "past",
  "life.stateCurrent": "current",
  "life.stateFuture": "future",
  "life.dayOfLife": "Day #{day} of life",
  "life.beforeBirth": "Before birth",
  "life.weekOfLife": "Week #{week} of life · {start} → {end}",
  "life.monthOfLife": "Age {age} · Month #{month}",
  "life.catPersonal": "Personal",
  "life.catEducation": "Education",
  "life.catCareer": "Career",
  "life.catFamily": "Family",
  "life.catTravel": "Travel",
  "life.catHealth": "Health",
  "life.catCreative": "Creative",

  "lunar.navLabel": "Lunar",
  "lunar.openAria": "Open lunar calendar and converter",
  "lunar.openTitle": "Lunar calendar and converter (Alt+L)",
  "lunar.toggleDatesTitle": "Show lunar dates",
  "lunar.title": "Lunar Calendar & Converter",
  "lunar.tzBadge": "Vietnamese lunar calendar · UTC+7",
  "lunar.closeAria": "Close lunar calendar lookup",
  "lunar.closeTitle": "Close (Esc)",
  "lunar.conversionDirectionAria": "Conversion direction",
  "lunar.modeSolarToLunar": "Solar → Lunar",
  "lunar.modeLunarToSolar": "Lunar → Solar",
  "lunar.solarDate": "Solar date",
  "lunar.stepDateAria": "Step date",
  "lunar.prevDay": "Previous day",
  "lunar.prev": "‹ Prev",
  "lunar.today": "Today",
  "lunar.next": "Next ›",
  "lunar.nextDay": "Next day",
  "lunar.lunarDay": "Lunar day",
  "lunar.lunarMonth": "Lunar month",
  "lunar.lunarYear": "Lunar year",
  "lunar.dayOption": "Day {day}",
  "lunar.dayOptionNamed": "{day} ({name})",
  "lunar.dayOptionNamedShort": "{day} ({name}, short month)",
  "lunar.monthOption": "{month} ({name})",
  "lunar.yearValue": "{year} ({name})",
  "lunar.decadeRange": "{start}–{end}",
  "lunar.pickDecade": "Choose a decade",
  "lunar.pickYear": "Choose a year",
  "lunar.backToDecades": "Back to decades",
  "lunar.leapMonth": "Leap month",
  "lunar.leapHint": "Leap month in {year}: month {month}",
  "lunar.noLeapHint": "{year} has no leap month",
  "lunar.yearRangeError": "Enter a lunar year from {min} to {max}.",
  "lunar.shortMonthError": "{month} of {year} is a short month with only 29 days.",
  "lunar.invalidDate": "That lunar date is not valid.",
  "lunar.chooseDay29": "Use day 29",
  "lunar.almanacAria": "Day almanac details",
  "lunar.solarEyebrow": "Solar",
  "lunar.lunarEyebrow": "Lunar",
  "lunar.lunarAbbr": "lunar",
  "lunar.leapTag": "Leap",
  "lunar.mung1": "New moon",
  "lunar.ram": "Full moon",
  "lunar.monthFull": "30 days",
  "lunar.monthShort": "29 days",
  "lunar.yearOf": "Year {name}",
  "lunar.dayCanChi": "Day:",
  "lunar.monthCanChi": "Month:",
  "lunar.tietKhi": "Solar term:",
  "lunar.sunrise": "Sunrise:",
  "lunar.sunset": "Sunset:",
  "lunar.sunPlace": "Ho Chi Minh City",
  "lunar.hoangDao": "Auspicious hours (6 slots)",
  "lunar.upcomingAria": "Upcoming lunar milestones",
  "lunar.upcomingHeading": "Upcoming",
  "lunar.nextYearsAria": "Next 5 years occurrences",
  "lunar.nextYearsHeading": "Next 5 years · {label}",
  "lunar.selectValidDate": "Select a valid lunar date to see upcoming years.",
  "lunar.weekend": "Weekend",
  "lunar.adjustedDay": "Day 29",
  "lunar.jumpCalendarTitle": "Jump to {date} in Calendar",
  "lunar.openInCalendarAria": "Open {title} in Calendar",
  "lunar.calJump": "Cal ↗",
  "lunar.openInCalendar": "Open in Calendar",
  "lunar.openInTimeline": "Open in Timeline",
  "lunar.createNote": "+ Note / Reminder on Date",
  "lunar.tomorrow": "Tomorrow",
  "lunar.yesterday": "Yesterday",
  "lunar.inDays": "in {count} days",
  "lunar.daysAgo": "{count} days ago",
  "lunar.inDaysShort": "in {count}d",
  "lunar.month1": "Month 1",
  "lunar.month12": "Month 12",
  "lunar.monthN": "Month {n}",
  "lunar.monthLeap": "Leap {month}",
  "lunar.mung1Of": "New moon, {month}",
  "lunar.ramOf": "Full moon, {month}",
  "lunar.holidayTet1": "Lunar New Year's Day",
  "lunar.holidayTet2": "Second day of Lunar New Year",
  "lunar.holidayTet3": "Third day of Lunar New Year",
  "lunar.holidayLantern": "Lantern Festival",
  "lunar.holidayColdFood": "Cold Food Festival",
  "lunar.holidayHungKings": "Hung Kings' Festival",
  "lunar.holidayVesak": "Vesak",
  "lunar.holidayDoanNgo": "Double Fifth Festival",
  "lunar.holidayVuLan": "Vu Lan Festival",
  "lunar.holidayMidAutumn": "Mid-Autumn Festival",
  "lunar.holidayKitchenGods": "Kitchen Gods' Day",
  "lunar.holidayGiaoThua": "Lunar New Year's Eve",

  "quick.navLabel": "Quick",
  "quick.openAria": "Open quick dashboard. DeepSeek is {status}, {remaining} left",
  "quick.openTitle": "{status} · {remaining} left (Q)",
  "quick.title": "Quick",
  "quick.subtitle": "Drag widgets to arrange them, or customise the board.",
  "quick.closeAria": "Close quick dashboard",
  "quick.closeTitle": "Close (Esc)",
  "quick.now": "Now",
  "quick.deepseek": "DeepSeek",
  "quick.peak": "Peak",
  "quick.offpeak": "Off-peak",
  "quick.endsIn": "Peak ends in {remaining}",
  "quick.startsIn": "Peak starts in {remaining}",
  "quick.reasonPeak": "Weekday peak window. Token prices are double the off-peak rate.",
  "quick.reasonWeekend": "Weekend. DeepSeek bills the whole day at off-peak rates.",
  "quick.reasonHoliday": "{holiday}. Chinese public holidays are off-peak all day.",
  "quick.reasonHolidayGeneric": "Chinese public holiday. Off-peak all day.",
  "quick.reasonOutside": "Outside the weekday peak windows.",
  "quick.todayWindows": "Today in Vietnam: {windows}",
  "quick.noPeakToday": "No peak window today.",
  "quick.beijingNow": "Beijing time now: {time}",
  "quick.unverified":
    "Holiday calendar for this year is not loaded yet. Weekday windows still apply.",
  "quick.flash": "deepseek-flash",
  "quick.pro": "deepseek-v4-pro",
  "quick.perMillion": "USD / 1M",
  "quick.cacheHit": "Input cache hit",
  "quick.cacheMiss": "Input cache miss",
  "quick.output": "Output",
  "quick.pricingLink": "Open DeepSeek pricing",
  "quick.comingUp": "Coming up (7 days)",
  "quick.comingUpEmpty": "No appointments, events, or birthdays in the next 7 days.",
  "quick.comingUpLoading": "Loading reminders…",
  "quick.notes": "Notes",
  "quick.notesTotal": "All notes",
  "quick.pinned": "Pinned",
  "quick.tasks": "Tasks",
  "quick.trash": "Trash",
  "quick.openLunar": "Open lunar calendar",
  "quick.openPeople": "Open People",
  "quick.moreComing": "+{count} more",
  "quick.today": "Today",
  "quick.tomorrow": "Tomorrow",
  "quick.until": "until {date}",
  "quick.customize": "Customise",
  "quick.done": "Done",
  "quick.addWidgets": "Add a widget",
  "quick.allShown": "Every widget is already on the board.",
  "quick.reset": "Reset layout",
  "quick.emptyBoard": "The board is empty. Customise it to add widgets.",
  "quick.removeWidget": "Remove {name}",
  "quick.moveWidget": "Move {name}. Drag, or use the arrow keys.",
  "quick.moved": "{name}: position {position} of {total}",
  "quick.sizeOf": "Size of {name}",
  "quick.size.small": "Small",
  "quick.size.wide": "Wide",
  "quick.size.tall": "Tall",
  "quick.size.large": "Large",
  "quick.widget.clock": "Clock",
  "quick.widget.lunar": "Lunar date",
  "quick.widget.deepseek": "DeepSeek rate",
  "quick.widget.upcoming": "Next 7 days",
  "quick.widget.capture": "Quick note",
  "quick.widget.tasks": "Open tasks",
  "quick.widget.goals": "Goals",
  "quick.widget.pinned": "Pinned notes",
  "quick.widget.stats": "Note counts",
  "quick.widget.spaces": "Spaces",
  "quick.open": "Open",
  "quick.capturePlaceholder": "Write it down before it goes…",
  "quick.captureSave": "Save note",
  "quick.captureSaved": "Saved as a private note",
  "quick.captureFailed": "Could not save. Your text is still here.",
  "quick.tasksEmpty": "No open tasks.",
  "quick.goalsEmpty": "No active goals.",
  "quick.pinnedEmpty": "Pin a note to keep it here.",
  "quick.spacesEmpty": "No spaces yet.",
  "quick.loading": "Loading…",
  "quick.loadFailed": "Could not load this.",
  "quick.retry": "Try again",
  "quick.goodHours": "Good hours",
  "quick.inDays": "in {count}d",
  "quick.holiday.newYear": "New Year",
  "quick.holiday.springFestival": "Spring Festival",
  "quick.holiday.qingming": "Qingming",
  "quick.holiday.laborDay": "Labour Day",
  "quick.holiday.dragonBoat": "Dragon Boat Festival",
  "quick.holiday.midAutumn": "Mid-Autumn Festival",
  "quick.holiday.nationalDay": "National Day",

  // Public home redesign: intro, stream states, footer
  "nav.now": "Now",
  "nav.shelf": "Shelf",
  "nav.ask": "Ask",
  "nav.rss": "RSS feed",
  "footer.sectionSite": "This site",
  "footer.sectionMore": "More",
  "footer.backToTop": "Back to top",
  "home.introTitle": "Hi, I’m Brian Cao.",
  "home.introLede": "I {code}, {notes} and {films}. Not famous yet, just shipping fun things.",
  "home.introLede.code": "write code",
  "home.introLede.notes": "keep notes in public",
  "home.introLede.films": "collect AI films",
  "home.waysLabel": "Where to go next",
  "home.feedHint": "Follow new posts in a feed reader",
  "home.pulseLabel": "Publishing rhythm, last {weeks} weeks",
  "home.pulseTotal": "{count} public entries",
  "home.pulseLatest": "latest {date}",
  "home.pulseWeek": "Week of {date}: {count}",
  "home.featuredTitle": "Featured",
  "home.allFilms": "All {count} films",
  "home.calendar": "Calendar",
  "home.calendarHint": "Pick a day to see what was posted then.",
  "home.allTags": "All tags",
  "home.noTagsYet": "No tags yet.",
  "home.clearAll": "Clear filters",
  "home.browseAll": "Browse everything",
  "home.emptyFilteredTitle": "Nothing matches these filters",
  "home.emptyFilteredBody": "Try a different word, remove a filter, or go back to the full stream.",
  "home.emptyTypeTitle": "Nothing here yet",
  "home.emptyTypeBody":
    "Nothing of this kind has been published yet. The rest of the stream is one tap away.",
  "home.emptyAllTitle": "Nothing published yet",
  "home.emptyAllBody": "Come back soon, or follow the RSS feed to know when the first post lands.",
  "home.endOfFeed": "That’s everything: {count} entries.",
  "home.backToTop": "Back to top",
  "home.typeDesc.post": "Short updates and passing thoughts",
  "home.typeDesc.article": "Longer writing, worked through",
  "home.typeDesc.image": "Photos and things seen",
  "home.typeDesc.code": "Snippets worth keeping",
  "home.typeDesc.video": "Videos worth the time",
}

const zh: CoreMessages = {
  "site.title": "anh.pw — Brian Cao",
  "site.description": "Brian Cao（曹红英）的个人笔记、想法、图片与链接。",

  "nav.feed": "动态",
  "nav.feed.desc": "笔记、文章、影像与日常随想",
  "nav.links": "链接",
  "nav.links.desc": "精选网页书签与去处",
  "nav.quotes": "摘录",
  "nav.quotes.desc": "值得留存的句子与灵感",
  "nav.tags": "标签",
  "nav.tags.desc": "按主题浏览归档脉络",
  "nav.about": "关于",
  "nav.about.desc": "关于 Brian 与这座小站",
  "nav.features": "功能架构",
  "nav.features.desc": "交互式探索 anh.pw 的系统设计与能力",
  "nav.affiliate": "联盟链接",
  "nav.affiliate.desc": "透明的联盟链接说明",
  "nav.legal": "法律条款",
  "nav.legal.desc": "使用条款与版权声明",
  "nav.mainMenu": "主菜单",
  "nav.openMenu": "打开菜单",
  "nav.closeMenu": "关闭菜单",
  "nav.main": "主导航",
  "nav.login": "登录",
  "nav.login.desc": "登录管理员工作台",
  "nav.signOut": "退出",
  "nav.signedInAs": "登录身份",
  "nav.notes": "笔记",
  "nav.notes.desc": "随手记与私人草稿箱",
  "nav.dash": "管理后台",
  "nav.dash.desc": "管理文章、媒体与设置",
  "nav.sectionExplore": "浏览空间",
  "nav.sectionDesk": "站点与工具",
  "nav.todayArchive": "今日归档",

  "footer.tagline": "Brian Cao 的网络角落",
  "footer.release": "版本",
  "footer.releaseTitle": "已部署版本",

  "filter.all": "全部",
  "filter.images": "图片",
  "filter.articles": "文章",
  "filter.links": "链接",
  "filter.quotes": "摘录",
  "filter.code": "代码",
  "filter.videos": "视频",
  "filter.notes": "笔记",
  "filter.contentTypeAria": "内容类型筛选",

  "type.post": "帖子",
  "type.article": "文章",
  "type.image": "图片",
  "type.link": "链接",
  "type.code": "代码",
  "type.video": "视频",
  "type.quote": "摘录",
  "type.note": "笔记",

  "feed.filteringBy": "筛选：",
  "feed.clear": "清除",
  "feed.loadError": "无法加载动态，请重试。",
  "feed.retry": "重试",
  "feed.empty": "暂无内容。",
  "feed.emptyTryClear": " 试试清除筛选？",
  "feed.endMarker": "— 到底了 —",

  "heatmap.activity": "活动",
  "heatmap.less": "少",
  "heatmap.more": "多",
  "heatmap.post": "篇",
  "heatmap.posts": "篇",
  "heatmap.totalPosts": "{count} 篇",
  "heatmap.cellAria": "{date}：{count} 篇",

  "search.placeholder": "搜索标题、正文、标签…",
  "search.label": "搜索",
  "search.noResults": "无结果",
  "search.pages": "页面",
  "search.content": "内容",
  "search.tags": "标签",
  "search.dash": "管理后台",
  "search.actions": "操作",
  "search.myComments": "我的评论",
  "search.myPosts": "我评论过的文章",
  "search.loading": "搜索中…",
  "search.signIn": "登录",
  "search.adminLogin": "管理员登录",
  "search.switchLanguage": "切换语言为 {lang}",
  "search.viewSite": "查看网站",
  "search.themeToLight": "切换到浅色主题",
  "search.themeToDark": "切换到深色主题",
  "search.themeToSystem": "跟随系统主题",

  "me.eyebrow": "你",
  "me.title": "我的动态",
  "me.lede": "{name} 参与过的评论与文章。",
  "me.postsHeading": "你评论过的文章",
  "me.postsEmpty": "你还没有评论过任何文章。",
  "me.commentsHeading": "你的评论",
  "me.commentsEmpty": "暂无评论。",
  "me.commentCount": "{count} 条评论",
  "me.statusApproved": "已发布",
  "me.statusPending": "待审核",
  "me.statusSpam": "已移除",
  "me.viewActivity": "查看我的动态",
  "me.latestComment": "最新评论",

  "tag.cloudAria": "标签云",

  "comments.title": "评论",
  "comments.empty": "暂无评论，来抢沙发吧！",
  "comments.trusted": "可信",
  "comments.placeholder": "写下评论…",
  "comments.submit": "发表评论",
  "comments.submitting": "发送中…",
  "comments.loginPrompt": "登录后评论：",
  "comments.loginWith": "使用",
  "comments.commentingAs": "评论身份",
  "comments.owner": "作者",
  "comments.signOut": "退出",
  "comments.pending": "感谢！你的评论正在等待审核。",
  "comments.published": "评论已发布！",
  "comments.submitError": "评论提交失败。",
  "comments.networkError": "网络错误，请重试。",

  "theme.toggle": "切换主题",
  "theme.light": "浅色",
  "theme.dark": "深色",
  "theme.system": "跟随系统",

  "copy.label": "复制链接",
  "copy.copied": "已复制",

  "lang.switcher": "语言",

  "a11y.skipToContent": "跳转到主要内容",

  "explore.eyebrow": "浏览归档",

  "about.eyebrow": "个人归档",
  "about.title": "关于 anh.pw",
  "about.lede":
    "这是曹红英（Brian Cao）的个人网站与笔记本，记录短文、长文、图片、链接、代码以及值得留存的事物。",
  "about.whatLivesHere": "这里有什么",
  "about.whatLivesHereBody1": "所有内容按时间汇集在一处。可通过动态浏览最新条目，或通过 ",
  "about.whatLivesHereBody2": " 追踪多年来的主题。",
  "about.wip": "持续建设中",
  "about.wipBody": "anh.pw 自托管且刻意保持精简，会随背后的想法、工具与实验一同演变。",
  "about.back": "← 返回动态",

  "affiliate.eyebrow": "说明",
  "affiliate.title": "联盟链接",
  "affiliate.lede": "本站部分链接为联盟链接。本页说明这意味着什么，以及不意味着什么。",
  "affiliate.what": "什么是联盟链接",
  "affiliate.whatBody":
    "联盟链接是带有追踪参数的普通链接。如果你点击后购买了相关产品或服务，公司可能会向我支付一小笔佣金。我只会分享自己本来就会推荐的东西。",
  "affiliate.cost": "对你意味着什么",
  "affiliate.costBody":
    "使用联盟链接不会让你多付钱。无论你用我的链接还是直接访问，价格都一样。佣金由公司支付，而不是从你的订单里额外收取。",
  "affiliate.independence": "独立性",
  "affiliate.independenceBody":
    "联盟收入有助于维持 anh.pw 的运转，但不会收买我的判断。我不会只因为有佣金就推荐某样东西。如果你不想使用联盟链接，也可以自行搜索对应的产品或页面。",
  "affiliate.back": "← 返回动态",

  "legal.eyebrow": "条款",
  "legal.title": "服务条款",
  "legal.lede": "使用 anh.pw（Brian Cao 的个人网站与笔记本）的简明条款。",
  "legal.site": "本站是什么",
  "legal.siteBody":
    "anh.pw 是 Brian Cao（曹红英）的个人网站与笔记本，分享短文、长文、图片、链接、代码以及其他值得留存的内容。它不是公司产品，也不是商业服务。",
  "legal.ownership": "内容归属",
  "legal.ownershipBody":
    "除非另有说明，本站内容归 Brian Cao 所有。你可以链接并在注明出处的情况下引用简短片段。未经许可，请勿大量转载。",
  "legal.comments": "评论与用户内容",
  "legal.commentsBody":
    "如果你发表评论或其他内容，须对所发内容负责。请勿提交违法、有害或侵犯他人权利的内容。我可以酌情审核、编辑或删除评论。",
  "legal.warranties": "免责声明",
  "legal.warrantiesBody":
    "本站按「现状」提供，用于个人分享。我不保证网站始终可用、完整、准确或无错误。请自行判断如何使用。",
  "legal.liability": "责任限制",
  "legal.liabilityBody":
    "在法律允许的范围内，Brian Cao 不对因使用本站、其内容或站外链接而产生的任何损失或损害承担责任。这是个人博客，不构成专业建议。",
  "legal.links": "外部与联盟链接",
  "legal.linksBody1":
    "指向其他网站的链接仅为方便提供，我对其内容或政策不承担责任。部分链接可能是联盟链接——详见",
  "legal.linksBody2": "页面。",
  "legal.changes": "条款变更",
  "legal.changesBody":
    "我可能不时更新这些条款。本页所载为现行版本。条款变更后继续使用本站，即表示你接受更新后的条款。",
  "legal.contact": "疑问",
  "legal.contactBody1": "如对本条款有疑问，请查看",
  "legal.contactBody2": "页面，或通过本站联系。",
  "legal.back": "← 返回动态",

  "tags.title": "标签",
  "tags.lede": "浏览网站上反复出现的想法、地点与项目。",
  "tags.empty": "暂无标签，归档增长后会出现在这里。",
  "tags.allTagsAria": "全部标签",
  "tags.item": "条",
  "tags.items": "条",

  "error404.title": "未找到 — anh.pw",
  "error404.description": "你访问的页面在 anh.pw 上不存在。",
  "error404.heading": "未找到",
  "error404.body": "该页面不存在或可能已移动。",
  "error404.back": "← 返回首页",

  "error500.title": "服务器错误 — anh.pw",
  "error500.description": "服务器发生错误，请稍后重试。",
  "error500.heading": "服务器错误",
  "error500.body": "抱歉，出了点问题，请稍后再试。",
  "error500.back": "← 返回首页",

  "daily.eyebrow": "每日归档",
  "daily.empty": "这一天没有发布内容。",
  "daily.description": "{date} 发布的内容",

  "post.preview": "预览 — 此 {status} 内容对公众不可见。",
  "post.previewMode": "预览模式（{status}）",
  "post.unlistedBanner": "不公开链接 — 仅持有此链接的人可查看，不会出现在公开动态中。",
  "post.protectedBanner": "受保护文章",
  "post.protectedAdminUnlocked": "已解锁（管理员权限）",
  "post.protectedUnlocked": "内容已解锁。",
  "post.protectedTitle": "此内容受密码保护",
  "post.protectedDesc": "请输入密码以查看此内容。",
  "post.protectedPlaceholder": "输入密码…",
  "post.protectedIncorrect": "密码错误，请重试。",
  "post.protectedEmpty": "请输入密码。",
  "post.protectedTooMany": "尝试次数过多，请在 {minutes} 分钟后重试。",
  "post.unlock": "解锁",
  "post.availableIn": "可用语言",
  "post.readIn": "阅读语言：",
  "post.articleLanguage": "文章语言",
  "post.backToFeed": "← 返回动态",
  "post.edit": "编辑",
  "post.share": "分享文章",
  "post.shareSuccess": "已复制页面链接！",
  "quote.notes": "注解与背景",

  "note.protectedBadge": "密码保护",
  "note.privateBadge": "私密",
  "note.defaultTitle": "笔记",

  "auth.title": "登录 — anh.pw",
  "auth.description": "管理员登录",
  "auth.heading": "管理员登录",
  "auth.lede": "登录以管理你的网站。",
  "auth.notConfigured": "登录功能尚未配置。",
  "auth.expectedRedirect": "预期回调 URI：",
  "auth.signIn": "登录",
  "auth.backToSite": "← 返回首页",

  "home.bioTagline": "创造者、笔记收集者与 AI 短片策展人。还没出名，只是认真做有趣的东西。",
  "home.sidebarToggle": "切换侧边栏",
  "home.collections": "空间",
  "home.viewStream": "全部动态",
  "home.viewFilms": "AI 电影",
  "home.viewNotes": "公开笔记",
  "home.viewPlayground": "游乐场",
  "home.colsLabel": "列数",
  "home.colsAuto": "自动",
  "home.searchPlaceholder": "筛选文章、链接、摘录…",
  "home.surpriseMe": "手气不错",
  "home.shareView": "分享视图",
  "home.shareLink": "复制链接",
  "home.copyQuickLink": "复制抽屉链接",
  "home.copySharedView": "复制独立分享页链接",
  "home.copyCanonicalLink": "复制完整页面链接",
  "home.copyQuote": "复制摘录文本",
  "home.copyNote": "复制笔记内容",
  "home.copyExternal": "复制外部链接",
  "home.activityShow": "展开日历",
  "home.activityHide": "收起日历",
  "home.spotlightShow": "显示精选",
  "home.spotlightHide": "隐藏精选",
  "home.featuredFilm": "精选 AI 短片",
  "home.quoteSpark": "每日灵感摘录",
  "home.shuffle": "换一条",
  "home.playgroundSpot": "互动实验角",
  "home.openPlayground": "进入游乐场 →",
  "home.watchFilm": "观看原片",
  "home.quickRead": "快速阅读",
  "home.openFullPage": "打开完整页面",
  "home.prevItem": "上一条",
  "home.nextItem": "下一条",
  "home.closeDrawer": "关闭",
  "home.protectedNote": "此内容受密码保护，请打开完整页面解锁。",
  "home.commentsCount": "{count} 条评论",
  "home.minRead": "约 {min} 分钟",
  "home.filmsSubtitle": "收藏并分享来自 YouTube、Facebook 等全网精彩 AI 短片。",
  "home.allModels": "全部影片",
  "home.director": "来源",
  "home.notesSubtitle": "公开发布的随手记与数字花园灵感片段。",
  "home.notesEmpty": "暂无公开笔记，敬请期待！",
  "home.pinned": "置顶",
  "home.playgroundTitle": "游乐场与实验室",
  "home.playgroundSubtitle": "互动小工具、摘录卡片工坊与 Brian 的个人项目。",
  "home.quoteStudio": "可分享摘录卡片工坊",
  "home.quoteThemePaper": "米纸",
  "home.quoteThemeInk": "墨黑",
  "home.quoteThemeCoral": "珊瑚",
  "home.serendipityTitle": "随机灵感轮盘",
  "home.serendipityDesc": "无聊了？摇一摇随机发现一篇笔记、好链接、摘录或 AI 短片。",
  "home.rollGem": "随机发现一条",
  "home.projectsTitle": "个人项目与链接",
  "home.projectVietCoTuongDesc": "可在线对弈、分享与嵌入棋盘的中国象棋平台。",
  "home.projectAnhPwTitle": "anh.pw 数字角落",
  "home.projectAnhPwDesc": "基于 Astro + Svelte 5 + Postgres 自托管的写作、笔记与 AI 短片空间。",
  "home.visit": "访问 ↗",
  "home.interactive": "互动",
  "home.colophon": "关于本站与快捷键",
  "home.shortcuts": "快捷键",
  "home.filterTags": "筛选标签…",
  "home.noMatchingTags": "没有匹配的标签",
  "home.loadingItem": "加载中…",
  "home.itemNotFound": "无法加载该内容。",

  "toast.copiedPageLink": "已复制当前页面链接！",
  "toast.copiedSiteLink": "已复制主页链接！",
  "toast.copiedPostLink": "已复制文章链接！",
  "toast.copiedNoteLink": "已复制笔记链接！",
  "toast.copiedQuoteLink": "已复制摘录链接！",
  "toast.copiedQuoteText": "已复制摘录文本！",
  "toast.copiedExternalLink": "已复制外部链接！",
  "toast.copiedFilmLink": "已复制 AI 短片链接！",
  "toast.copiedQuickLink": "已复制快速阅读链接！",
  "toast.copiedSharedView": "已复制独立分享页链接！",
  "toast.copiedFullPageLink": "已复制完整页面链接！",
  "toast.copiedNoteText": "已复制笔记内容！",
  "toast.copiedTitleAndLink": "已复制标题与页面链接！",
  "toast.copiedProjectLink": "已复制项目链接！",

  "life.navLabel": "人生",
  "life.title": "人生日历",
  "life.loading": "正在加载人生日历…",
  "life.eyebrow": "Memento Mori · 个人系统",
  "life.setupTitle": "设置你的人生日历",
  "life.settingsTitle": "人生日历设置",
  "life.setupSub": "将你的一生可视化为年、月、周、日的矩阵——并与笔记、日记、目标和人脉相连。",
  "life.close": "关闭",
  "life.birthDate": "出生日期",
  "life.expectedLifespan": "预期寿命（年）",
  "life.defaultZoom": "默认缩放层级",
  "life.zoomYearsOption": "年（{count} 格）",
  "life.zoomMonthsOption": "月（{count} 格）",
  "life.zoomWeeksOption": "周（约 {count} 格）",
  "life.mottoLabel": "个人座右铭（可选）",
  "life.mottoPlaceholder": "例如：人生不过四千周，认真度过每一周。",
  "life.saving": "保存中…",
  "life.saveChanges": "保存更改",
  "life.createCalendar": "创建我的人生日历",
  "life.exportSvg": "导出 SVG",
  "life.exportPng": "导出 PNG",
  "life.settings": "设置",
  "life.lived": "已度过",
  "life.ahead": "剩余",
  "life.yearsLeft": "剩 {count} 年",
  "life.currentAge": "当前年龄",
  "life.ofYears": "共 {count} 年",
  "life.weeks": "周数",
  "life.days": "天数",
  "life.remaining": "剩余 {count}",
  "life.storyAndBucket": "阶段与愿望清单",
  "life.chaptersCount": "{count} 个阶段",
  "life.peopleCount": "{count} 位联系人",
  "life.tabGrid": "人生网格",
  "life.tabStory": "阶段与里程碑",
  "life.tabBucket": "愿望清单",
  "life.tabPeople": "亲友时间线",
  "life.zoomYears": "年 ({count})",
  "life.zoomMonths": "月 ({count})",
  "life.zoomWeeks": "周 ({count})",
  "life.zoomDays": "日 ({count})",
  "life.crumbLife": "一生 ({count}年)",
  "life.ageLabel": "{age} 岁",
  "life.heatToggle": "笔记与日记热力",
  "life.addMilestoneBtn": "+ 里程碑",
  "life.pinMilestoneTitle": "标记人生里程碑",
  "life.cancel": "取消",
  "life.milestonePlaceholder": "例如：大学毕业、发布第一个产品…",
  "life.pin": "标记",
  "life.legendPast": "已过",
  "life.legendPresent": "当前",
  "life.legendFuture": "未来",
  "life.legendMilestone": "里程碑",
  "life.legendActivity": "笔记 / 日记",
  "life.hintYears": "点击查看详情 · 双击放大该年的 12 个月。",
  "life.hintMonths": "每格代表生命中的 1 个月。悬停预览，点击查看，双击进入该月每日。",
  "life.hintWeeks": "每行代表 1 岁（52 周）。悬停预览，点击查看，双击进入该月每日。",
  "life.hintDays": "一生中的每一天。悬停预览，点击查看，双击打开该月。",
  "life.modeAll": "一生全部 ({count})",
  "life.modeFocusedYear": "单年视图 (12)",
  "life.modeFocusedMonth": "单月视图",
  "life.prev": "← 上一月",
  "life.next": "下一月 →",
  "life.jumpToday": "回到今天",
  "life.zoomIntoMonths": "放大到月 →",
  "life.zoomIntoDays": "放大到日 →",
  "life.notesCount": "笔记 ({count})",
  "life.openJournal": "打开日记",
  "life.chaptersHeading": "人生阶段",
  "life.milestonesHeading": "里程碑 ({count})",
  "life.pinHere": "+ 在此标记",
  "life.noMilestonesPeriod": "该时段暂无里程碑。",
  "life.journalHeading": "日记回顾",
  "life.goalsHeading": "该时段目标",
  "life.chaptersDesc": "在网格上为人生不同时期着色（如童年、大学、创业）。",
  "life.chapterTitlePlaceholder": "阶段名称（如：大学时代）",
  "life.start": "开始",
  "life.endBlankOngoing": "结束（留空表示进行中）",
  "life.chapterDescPlaceholder": "简短描述（可选）",
  "life.addChapter": "添加阶段",
  "life.updateChapter": "更新阶段",
  "life.noChapters": "暂无人生阶段，请先在上方添加。",
  "life.present": "至今",
  "life.edit": "编辑",
  "life.delete": "删除",
  "life.milestonesDesc": "标记重要日期——它们会在人生网格上显示为金色星标。",
  "life.milestoneTitlePlaceholder": "里程碑标题",
  "life.date": "日期",
  "life.category": "分类",
  "life.notePlaceholder": "感想或备注（可选）",
  "life.pinMilestone": "添加里程碑",
  "life.updateMilestone": "更新里程碑",
  "life.noMilestones": "暂无里程碑。",
  "life.bucketTitle": "人生愿望清单",
  "life.bucketDesc": "在时间流逝前想体验的事。勾选完成后会自动标记到人生网格中。",
  "life.openActiveGoals": "打开当前目标 →",
  "life.bucketPlaceholder": "例如：看极光、写一本书、徒步多洛米蒂…",
  "life.add": "添加",
  "life.adding": "添加中…",
  "life.all": "全部",
  "life.noBucketItems": "该分类下暂无愿望。",
  "life.completedOn": "完成于 {date}",
  "life.peopleTitle": "亲友时间线",
  "life.peopleDesc": "根据联系人中的出生年份与联系频率，自动估算与亲友相聚的剩余时间与次数。",
  "life.managePeople": "管理联系人 →",
  "life.allCircles": "全部圈层",
  "life.assumedLifespan": "假设寿命：",
  "life.noPeople": "当前圈层中暂无带出生年份的联系人。请在「联系人」中补充出生年份。",
  "life.goPeopleHub": "前往联系人中心",
  "life.yearsLeftLabel": "剩余年数",
  "life.weeksLeftLabel": "剩余周数",
  "life.visitsLabel": "次相聚（每 {days} 天）",
  "life.statePast": "已过",
  "life.stateCurrent": "当前",
  "life.stateFuture": "未来",
  "life.dayOfLife": "生命第 {day} 天",
  "life.beforeBirth": "出生前",
  "life.weekOfLife": "生命第 {week} 周 · {start} → {end}",
  "life.monthOfLife": "{age} 岁 · 第 {month} 个月",
  "life.catPersonal": "个人",
  "life.catEducation": "学业",
  "life.catCareer": "事业",
  "life.catFamily": "家庭",
  "life.catTravel": "旅行",
  "life.catHealth": "健康",
  "life.catCreative": "创作",

  "lunar.navLabel": "农历",
  "lunar.openAria": "打开农历与换算",
  "lunar.openTitle": "农历与换算 (Alt+L)",
  "lunar.toggleDatesTitle": "显示农历日期",
  "lunar.title": "农历与换算",
  "lunar.tzBadge": "越南农历 · UTC+7",
  "lunar.closeAria": "关闭农历查询",
  "lunar.closeTitle": "关闭 (Esc)",
  "lunar.conversionDirectionAria": "换算方向",
  "lunar.modeSolarToLunar": "公历 → 农历",
  "lunar.modeLunarToSolar": "农历 → 公历",
  "lunar.solarDate": "公历日期",
  "lunar.stepDateAria": "切换日期",
  "lunar.prevDay": "前一天",
  "lunar.prev": "‹ 上一天",
  "lunar.today": "今天",
  "lunar.next": "下一天 ›",
  "lunar.nextDay": "后一天",
  "lunar.lunarDay": "农历日",
  "lunar.lunarMonth": "农历月",
  "lunar.lunarYear": "农历年",
  "lunar.dayOption": "{day}日",
  "lunar.dayOptionNamed": "{day}（{name}）",
  "lunar.dayOptionNamedShort": "{day}（{name}，小月）",
  "lunar.monthOption": "{month}（{name}）",
  "lunar.yearValue": "{year}（{name}）",
  "lunar.decadeRange": "{start}–{end}",
  "lunar.pickDecade": "选择年代",
  "lunar.pickYear": "选择年份",
  "lunar.backToDecades": "返回年代",
  "lunar.leapMonth": "闰月",
  "lunar.leapHint": "{year}年闰{month}月",
  "lunar.noLeapHint": "{year}年无闰月",
  "lunar.yearRangeError": "请输入 {min} 到 {max} 之间的农历年份。",
  "lunar.shortMonthError": "{year}年{month}是小月，只有29天。",
  "lunar.invalidDate": "农历日期无效。",
  "lunar.chooseDay29": "改选29日",
  "lunar.almanacAria": "当日农历详情",
  "lunar.solarEyebrow": "公历",
  "lunar.lunarEyebrow": "农历",
  "lunar.lunarAbbr": "农历",
  "lunar.leapTag": "闰",
  "lunar.mung1": "初一",
  "lunar.ram": "十五",
  "lunar.monthFull": "大月",
  "lunar.monthShort": "小月",
  "lunar.yearOf": "{name}年",
  "lunar.dayCanChi": "日柱：",
  "lunar.monthCanChi": "月柱：",
  "lunar.tietKhi": "节气：",
  "lunar.sunrise": "日出：",
  "lunar.sunset": "日落：",
  "lunar.sunPlace": "胡志明市",
  "lunar.hoangDao": "黄道吉时（6个时辰）",
  "lunar.upcomingAria": "即将到来的农历节点",
  "lunar.upcomingHeading": "即将到来",
  "lunar.nextYearsAria": "未来五年对应日期",
  "lunar.nextYearsHeading": "未来五年 · {label}",
  "lunar.selectValidDate": "请选择有效的农历日期以查看未来年份。",
  "lunar.weekend": "周末",
  "lunar.adjustedDay": "29日",
  "lunar.jumpCalendarTitle": "在日历中跳转到 {date}",
  "lunar.openInCalendarAria": "在日历中打开{title}",
  "lunar.calJump": "日历 ↗",
  "lunar.openInCalendar": "在日历中打开",
  "lunar.openInTimeline": "在时间线中打开",
  "lunar.createNote": "+ 在此日期添加笔记 / 提醒",
  "lunar.tomorrow": "明天",
  "lunar.yesterday": "昨天",
  "lunar.inDays": "{count}天后",
  "lunar.daysAgo": "{count}天前",
  "lunar.inDaysShort": "{count}天后",
  "lunar.month1": "正月",
  "lunar.month12": "腊月",
  "lunar.monthN": "{n}月",
  "lunar.monthLeap": "闰{month}",
  "lunar.mung1Of": "{month}初一",
  "lunar.ramOf": "{month}十五",
  "lunar.holidayTet1": "春节初一",
  "lunar.holidayTet2": "春节初二",
  "lunar.holidayTet3": "春节初三",
  "lunar.holidayLantern": "元宵节",
  "lunar.holidayColdFood": "寒食节",
  "lunar.holidayHungKings": "雄王祭祖日",
  "lunar.holidayVesak": "佛诞",
  "lunar.holidayDoanNgo": "端午节",
  "lunar.holidayVuLan": "盂兰节",
  "lunar.holidayMidAutumn": "中秋节",
  "lunar.holidayKitchenGods": "灶王节",
  "lunar.holidayGiaoThua": "除夕",

  "quick.navLabel": "快捷",
  "quick.openAria": "打开快捷面板。DeepSeek 当前为{status}，剩余 {remaining}",
  "quick.openTitle": "{status} · 剩余 {remaining} (Q)",
  "quick.title": "快捷面板",
  "quick.subtitle": "拖动小组件调整位置，或自定义面板。",
  "quick.closeAria": "关闭快捷面板",
  "quick.closeTitle": "关闭 (Esc)",
  "quick.now": "此刻",
  "quick.deepseek": "DeepSeek",
  "quick.peak": "高峰",
  "quick.offpeak": "空闲",
  "quick.endsIn": "高峰将在 {remaining} 后结束",
  "quick.startsIn": "高峰将在 {remaining} 后开始",
  "quick.reasonPeak": "工作日高峰时段。Token 价格为空闲时段的两倍。",
  "quick.reasonWeekend": "周末。DeepSeek 全天按空闲价格计费。",
  "quick.reasonHoliday": "{holiday}。中国法定节假日全天空闲计价。",
  "quick.reasonHolidayGeneric": "中国法定节假日。全天空闲计价。",
  "quick.reasonOutside": "当前不在工作日高峰时段内。",
  "quick.todayWindows": "越南时间今日高峰：{windows}",
  "quick.noPeakToday": "今天没有高峰时段。",
  "quick.beijingNow": "当前北京时间：{time}",
  "quick.unverified": "尚未载入本年度节假日表。工作日时段规则仍然适用。",
  "quick.flash": "deepseek-flash",
  "quick.pro": "deepseek-v4-pro",
  "quick.perMillion": "美元 / 百万",
  "quick.cacheHit": "输入（缓存命中）",
  "quick.cacheMiss": "输入（缓存未命中）",
  "quick.output": "输出",
  "quick.pricingLink": "打开 DeepSeek 价格页",
  "quick.comingUp": "未来 7 天",
  "quick.comingUpEmpty": "未来 7 天没有约会、活动或生日。",
  "quick.comingUpLoading": "正在加载提醒…",
  "quick.notes": "笔记",
  "quick.notesTotal": "全部笔记",
  "quick.pinned": "置顶",
  "quick.tasks": "任务",
  "quick.trash": "回收站",
  "quick.openLunar": "打开农历",
  "quick.openPeople": "打开人际",
  "quick.moreComing": "还有 {count} 项",
  "quick.today": "今天",
  "quick.tomorrow": "明天",
  "quick.until": "至 {date}",
  "quick.customize": "自定义",
  "quick.done": "完成",
  "quick.addWidgets": "添加小组件",
  "quick.allShown": "所有小组件都已在面板上。",
  "quick.reset": "重置布局",
  "quick.emptyBoard": "面板为空。点“自定义”添加小组件。",
  "quick.removeWidget": "移除{name}",
  "quick.moveWidget": "移动{name}。拖动或使用方向键。",
  "quick.moved": "{name}：第 {position} 位，共 {total} 位",
  "quick.sizeOf": "{name}的大小",
  "quick.size.small": "小",
  "quick.size.wide": "宽",
  "quick.size.tall": "高",
  "quick.size.large": "大",
  "quick.widget.clock": "时钟",
  "quick.widget.lunar": "农历",
  "quick.widget.deepseek": "DeepSeek 费率",
  "quick.widget.upcoming": "未来 7 天",
  "quick.widget.capture": "快速笔记",
  "quick.widget.tasks": "待办任务",
  "quick.widget.goals": "目标",
  "quick.widget.pinned": "置顶笔记",
  "quick.widget.stats": "笔记统计",
  "quick.widget.spaces": "空间",
  "quick.open": "打开",
  "quick.capturePlaceholder": "趁还记得，先写下来…",
  "quick.captureSave": "保存笔记",
  "quick.captureSaved": "已保存为私密笔记",
  "quick.captureFailed": "保存失败，文字仍保留在这里。",
  "quick.tasksEmpty": "没有待办任务。",
  "quick.goalsEmpty": "没有进行中的目标。",
  "quick.pinnedEmpty": "置顶笔记后会显示在这里。",
  "quick.spacesEmpty": "还没有空间。",
  "quick.loading": "加载中…",
  "quick.loadFailed": "无法加载。",
  "quick.retry": "重试",
  "quick.goodHours": "吉时",
  "quick.inDays": "{count} 天后",
  "quick.holiday.newYear": "元旦",
  "quick.holiday.springFestival": "春节",
  "quick.holiday.qingming": "清明节",
  "quick.holiday.laborDay": "劳动节",
  "quick.holiday.dragonBoat": "端午节",
  "quick.holiday.midAutumn": "中秋节",
  "quick.holiday.nationalDay": "国庆节",

  // Public home redesign: intro, stream states, footer
  "nav.now": "近况",
  "nav.shelf": "书架",
  "nav.ask": "问答",
  "nav.rss": "RSS 订阅",
  "footer.sectionSite": "本站",
  "footer.sectionMore": "更多",
  "footer.backToTop": "回到顶部",
  "home.introTitle": "你好，我是 Brian Cao。",
  "home.introLede": "我{code}、{notes}，也{films}。还没出名，只是认真做有趣的东西。",
  "home.introLede.code": "写代码",
  "home.introLede.notes": "公开记笔记",
  "home.introLede.films": "收藏 AI 短片",
  "home.waysLabel": "接下来去哪儿",
  "home.feedHint": "用阅读器订阅新内容",
  "home.pulseLabel": "发布节奏 · 最近 {weeks} 周",
  "home.pulseTotal": "{count} 条公开内容",
  "home.pulseLatest": "最近 {date}",
  "home.pulseWeek": "{date} 那一周：{count} 条",
  "home.featuredTitle": "精选",
  "home.allFilms": "全部 {count} 部",
  "home.calendar": "日历",
  "home.calendarHint": "点选一天，查看当天发布的内容。",
  "home.allTags": "全部标签",
  "home.noTagsYet": "还没有标签。",
  "home.clearAll": "清除筛选",
  "home.browseAll": "浏览全部",
  "home.emptyFilteredTitle": "没有符合筛选条件的内容",
  "home.emptyFilteredBody": "换个关键词、去掉一个筛选条件，或回到完整列表。",
  "home.emptyTypeTitle": "这里还没有内容",
  "home.emptyTypeBody": "这一类还没有公开内容，其他内容就在旁边。",
  "home.emptyAllTitle": "还没有发布内容",
  "home.emptyAllBody": "过阵子再来，或订阅 RSS，第一时间看到新内容。",
  "home.endOfFeed": "到底了，共 {count} 条。",
  "home.backToTop": "回到顶部",
  "home.typeDesc.post": "短更新与随想",
  "home.typeDesc.article": "认真写下的长文",
  "home.typeDesc.image": "照片与所见",
  "home.typeDesc.code": "值得留存的代码片段",
  "home.typeDesc.video": "值得花时间的视频",
}

const vi: CoreMessages = {
  "site.title": "anh.pw — Brian Cao",
  "site.description":
    "Nhật ký cá nhân, suy nghĩ, hình ảnh và liên kết của Cao Hồng Anh (Brian Cao).",

  "nav.feed": "Bảng tin",
  "nav.feed.desc": "Ghi chú, bài viết, ảnh & dòng suy nghĩ",
  "nav.links": "Liên kết",
  "nav.links.desc": "Liên kết hay chọn lọc",
  "nav.quotes": "Trích dẫn",
  "nav.quotes.desc": "Câu nói đáng giữ lại",
  "nav.tags": "Thẻ",
  "nav.tags.desc": "Chủ đề xuyên suốt",
  "nav.about": "Giới thiệu",
  "nav.about.desc": "Về Brian & góc nhỏ này",
  "nav.features": "Tính năng",
  "nav.features.desc": "Khám phá tương tác kiến trúc & tính năng anh.pw",
  "nav.affiliate": "Affiliate",
  "nav.affiliate.desc": "Minh bạch liên kết",
  "nav.legal": "Pháp lý",
  "nav.legal.desc": "Điều khoản sử dụng",
  "nav.mainMenu": "Menu chính",
  "nav.openMenu": "Mở menu",
  "nav.closeMenu": "Đóng menu",
  "nav.main": "Chính",
  "nav.login": "Đăng nhập",
  "nav.login.desc": "Vào khu vực quản trị",
  "nav.signOut": "Đăng xuất",
  "nav.signedInAs": "Đăng nhập với tư cách",
  "nav.notes": "Ghi chú",
  "nav.notes.desc": "Sổ tay & nháp nhanh",
  "nav.dash": "Quản trị",
  "nav.dash.desc": "Bài viết, media & cài đặt",
  "nav.sectionExplore": "Khám phá",
  "nav.sectionDesk": "Tiện ích & Thông tin",
  "nav.todayArchive": "Hôm nay",

  "footer.tagline": "Góc online của Brian Cao",
  "footer.release": "Phiên bản",
  "footer.releaseTitle": "Phiên bản đã triển khai",

  "filter.all": "Tất cả",
  "filter.images": "Ảnh",
  "filter.articles": "Bài viết",
  "filter.links": "Liên kết",
  "filter.quotes": "Trích dẫn",
  "filter.code": "Code",
  "filter.videos": "Video",
  "filter.notes": "Ghi chú",
  "filter.contentTypeAria": "Lọc loại nội dung",

  "type.post": "Bài ngắn",
  "type.article": "Bài viết",
  "type.image": "Ảnh",
  "type.link": "Liên kết",
  "type.code": "Code",
  "type.video": "Video",
  "type.quote": "Trích dẫn",
  "type.note": "Ghi chú",

  "feed.filteringBy": "Đang lọc:",
  "feed.clear": "Xóa",
  "feed.loadError": "Không tải được bảng tin. Vui lòng thử lại.",
  "feed.retry": "Thử lại",
  "feed.empty": "Chưa có bài viết nào.",
  "feed.emptyTryClear": " Thử bỏ bộ lọc?",
  "feed.endMarker": "— Hết rồi —",

  "heatmap.activity": "Hoạt động",
  "heatmap.less": "Ít",
  "heatmap.more": "Nhiều",
  "heatmap.post": "bài",
  "heatmap.posts": "bài",
  "heatmap.totalPosts": "{count} bài",
  "heatmap.cellAria": "{date}: {count} bài",

  "search.placeholder": "Tìm tiêu đề, nội dung, thẻ…",
  "search.label": "Tìm kiếm",
  "search.noResults": "Không có kết quả",
  "search.pages": "Trang",
  "search.content": "Nội dung",
  "search.tags": "Thẻ",
  "search.dash": "Quản trị",
  "search.actions": "Thao tác",
  "search.myComments": "Bình luận của tôi",
  "search.myPosts": "Bài tôi đã bình luận",
  "search.loading": "Đang tìm…",
  "search.signIn": "Đăng nhập",
  "search.adminLogin": "Đăng nhập quản trị",
  "search.switchLanguage": "Đổi ngôn ngữ sang {lang}",
  "search.viewSite": "Xem trang",
  "search.themeToLight": "Chuyển sang giao diện sáng",
  "search.themeToDark": "Chuyển sang giao diện tối",
  "search.themeToSystem": "Theo giao diện hệ thống",

  "me.eyebrow": "Bạn",
  "me.title": "Hoạt động của tôi",
  "me.lede": "Bình luận và bài bạn đã tham gia với tư cách {name}.",
  "me.postsHeading": "Bài bạn đã bình luận",
  "me.postsEmpty": "Bạn chưa bình luận bài nào.",
  "me.commentsHeading": "Bình luận của bạn",
  "me.commentsEmpty": "Chưa có bình luận.",
  "me.commentCount": "{count} bình luận",
  "me.statusApproved": "Đã đăng",
  "me.statusPending": "Chờ duyệt",
  "me.statusSpam": "Đã gỡ",
  "me.viewActivity": "Xem hoạt động của tôi",
  "me.latestComment": "Bình luận mới nhất",

  "tag.cloudAria": "Đám mây thẻ",

  "comments.title": "Bình luận",
  "comments.empty": "Chưa có bình luận nào. Hãy là người đầu tiên!",
  "comments.trusted": "Tin cậy",
  "comments.placeholder": "Viết bình luận…",
  "comments.submit": "Gửi bình luận",
  "comments.submitting": "Đang gửi…",
  "comments.loginPrompt": "Đăng nhập để bình luận:",
  "comments.loginWith": "Tiếp tục với",
  "comments.commentingAs": "Bình luận với tư cách",
  "comments.owner": "Chủ trang",
  "comments.signOut": "Đăng xuất",
  "comments.pending": "Cảm ơn bạn! Bình luận đang chờ anh Brian duyệt 🙏",
  "comments.published": "Bình luận đã được đăng!",
  "comments.submitError": "Gửi bình luận thất bại.",
  "comments.networkError": "Lỗi mạng. Vui lòng thử lại.",

  "theme.toggle": "Đổi giao diện",
  "theme.light": "sáng",
  "theme.dark": "tối",
  "theme.system": "hệ thống",

  "copy.label": "Sao chép liên kết",
  "copy.copied": "Đã sao chép",

  "lang.switcher": "Ngôn ngữ",

  "a11y.skipToContent": "Chuyển đến nội dung chính",

  "explore.eyebrow": "Khám phá kho lưu trữ",

  "about.eyebrow": "Kho lưu trữ cá nhân",
  "about.title": "Về anh.pw",
  "about.lede":
    "Đây là trang cá nhân và nhật ký của Cao Hồng Anh, còn được gọi là Brian Cao. Nơi ghi lại ghi chú ngắn, bài dài, hình ảnh, liên kết, code và những thứ đáng giữ lại.",
  "about.whatLivesHere": "Có gì ở đây",
  "about.whatLivesHereBody1":
    "Mọi thứ được gom theo thời gian. Dùng bảng tin để xem bài mới, hoặc dùng ",
  "about.whatLivesHereBody2": " để theo dõi một chủ đề qua các năm.",
  "about.wip": "Đang xây dựng",
  "about.wipBody":
    "anh.pw tự host và cố ý giữ gọn. Trang web thay đổi cùng ý tưởng, công cụ và thử nghiệm phía sau.",
  "about.back": "← Về bảng tin",

  "affiliate.eyebrow": "Minh bạch",
  "affiliate.title": "Liên kết affiliate",
  "affiliate.lede":
    "Một số liên kết trên site này là liên kết affiliate. Trang này giải thích điều đó nghĩa là gì — và không nghĩa là gì.",
  "affiliate.what": "Liên kết affiliate là gì",
  "affiliate.whatBody":
    "Liên kết affiliate là liên kết bình thường kèm mã theo dõi. Nếu bạn nhấp rồi mua hàng sau đó, công ty có thể trả cho tôi một khoản hoa hồng nhỏ. Tôi chỉ chia sẻ những thứ mình vốn đã muốn giới thiệu.",
  "affiliate.cost": "Chi phí với bạn",
  "affiliate.costBody":
    "Dùng liên kết affiliate không làm bạn phải trả thêm. Giá bạn thấy giống nhau dù dùng link của tôi hay vào trực tiếp. Hoa hồng đến từ công ty, không phải phí phụ trên đơn hàng của bạn.",
  "affiliate.independence": "Tính độc lập",
  "affiliate.independenceBody":
    "Thu nhập affiliate giúp duy trì anh.pw, nhưng không mua được ý kiến của tôi. Tôi sẽ không giới thiệu thứ gì chỉ vì có hoa hồng. Nếu bạn không muốn dùng liên kết affiliate, bạn luôn có thể tự tìm sản phẩm hoặc trang đó.",
  "affiliate.back": "← Về bảng tin",

  "legal.eyebrow": "Điều khoản",
  "legal.title": "Điều khoản sử dụng",
  "legal.lede": "Điều khoản ngắn gọn khi dùng anh.pw — trang cá nhân và nhật ký của Brian Cao.",
  "legal.site": "Trang này là gì",
  "legal.siteBody":
    "anh.pw là trang web và nhật ký cá nhân của Brian Cao (Cao Hồng Anh). Nơi chia sẻ ghi chú, bài viết, hình ảnh, liên kết, code và những thứ đáng giữ. Đây không phải sản phẩm công ty hay dịch vụ thương mại.",
  "legal.ownership": "Quyền sở hữu nội dung",
  "legal.ownershipBody":
    "Trừ khi có ghi chú khác, nội dung trên site thuộc về Brian Cao. Bạn có thể liên kết và trích dẫn ngắn có ghi nguồn. Xin đừng đăng lại phần lớn nội dung khi chưa được phép.",
  "legal.comments": "Bình luận và nội dung người dùng",
  "legal.commentsBody":
    "Nếu bạn để lại bình luận hoặc nội dung khác, bạn chịu trách nhiệm về những gì mình đăng. Không gửi nội dung bất hợp pháp, gây hại, hoặc xâm phạm quyền của người khác. Tôi có thể kiểm duyệt, chỉnh sửa hoặc gỡ bình luận theo quyết định của mình.",
  "legal.warranties": "Không bảo đảm",
  "legal.warrantiesBody":
    "Site được cung cấp nguyên trạng, để chia sẻ cá nhân. Tôi không hứa site luôn sẵn sàng, đầy đủ, chính xác hay không lỗi. Hãy tự cân nhắc khi sử dụng.",
  "legal.liability": "Giới hạn trách nhiệm",
  "legal.liabilityBody":
    "Trong phạm vi pháp luật cho phép, Brian Cao không chịu trách nhiệm về thiệt hại phát sinh từ việc bạn dùng site này, nội dung của nó, hoặc liên kết tới site khác. Đây là blog cá nhân, không phải tư vấn chuyên môn.",
  "legal.links": "Liên kết ngoài và affiliate",
  "legal.linksBody1":
    "Liên kết tới website khác chỉ để tiện tham khảo. Tôi không chịu trách nhiệm về nội dung hay chính sách của họ. Một số liên kết có thể là affiliate — xem trang ",
  "legal.linksBody2": " để biết thêm.",
  "legal.changes": "Thay đổi điều khoản",
  "legal.changesBody":
    "Tôi có thể cập nhật các điều khoản này theo thời gian. Phiên bản trên trang này là phiên bản hiện hành. Tiếp tục dùng site sau khi có thay đổi nghĩa là bạn chấp nhận điều khoản đã cập nhật.",
  "legal.contact": "Câu hỏi",
  "legal.contactBody1": "Nếu bạn có câu hỏi về các điều khoản này, xem trang ",
  "legal.contactBody2": " hoặc liên hệ qua site.",
  "legal.back": "← Về bảng tin",

  "tags.title": "Thẻ",
  "tags.lede": "Duyệt các ý tưởng, địa điểm và dự án lặp lại trên site.",
  "tags.empty": "Chưa có thẻ nào. Chúng sẽ xuất hiện khi kho lưu trữ lớn hơn.",
  "tags.allTagsAria": "Tất cả thẻ",
  "tags.item": "mục",
  "tags.items": "mục",

  "error404.title": "Không tìm thấy — anh.pw",
  "error404.description": "Trang bạn tìm không tồn tại trên anh.pw.",
  "error404.heading": "Không tìm thấy",
  "error404.body": "Trang này không tồn tại hoặc đã được chuyển đi.",
  "error404.back": "← Về trang chủ",

  "error500.title": "Lỗi máy chủ — anh.pw",
  "error500.description": "Đã xảy ra lỗi trên máy chủ. Vui lòng thử lại sau.",
  "error500.heading": "Lỗi máy chủ",
  "error500.body": "Xin lỗi, có lỗi xảy ra. Vui lòng thử lại sau một chút.",
  "error500.back": "← Về trang chủ",

  "daily.eyebrow": "Lưu trữ theo ngày",
  "daily.empty": "Không có bài nào được đăng trong ngày này.",
  "daily.description": "Nội dung đăng ngày {date}",

  "post.preview": "Xem trước — {status} này chưa công khai.",
  "post.previewMode": "Chế độ xem trước ({status})",
  "post.unlistedBanner":
    "Bài không công khai — Chỉ ai có đường dẫn mới xem được. Không hiển thị trên bảng tin.",
  "post.protectedBanner": "Bài viết có mật khẩu",
  "post.protectedAdminUnlocked": "Đã mở khóa (Quyền quản trị)",
  "post.protectedUnlocked": "Nội dung đã được mở khóa.",
  "post.protectedTitle": "Nội dung này được bảo vệ bằng mật khẩu",
  "post.protectedDesc": "Nhập mật khẩu để xem nội dung này.",
  "post.protectedPlaceholder": "Nhập mật khẩu…",
  "post.protectedIncorrect": "Sai mật khẩu. Vui lòng thử lại.",
  "post.protectedEmpty": "Vui lòng nhập mật khẩu.",
  "post.protectedTooMany": "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau {minutes} phút.",
  "post.unlock": "Mở khóa",
  "post.availableIn": "Ngôn ngữ hiện có",
  "post.readIn": "Đọc bằng:",
  "post.articleLanguage": "Ngôn ngữ bài viết",
  "post.backToFeed": "← Về bảng tin",
  "post.edit": "Chỉnh sửa",
  "post.share": "Chia sẻ bài viết",
  "post.shareSuccess": "Đã chép link trang!",
  "quote.notes": "Ghi chú & bối cảnh",

  "note.protectedBadge": "Có mật khẩu",
  "note.privateBadge": "Riêng tư",
  "note.defaultTitle": "Ghi chú",

  "auth.title": "Đăng nhập — anh.pw",
  "auth.description": "Đăng nhập quản trị",
  "auth.heading": "Đăng nhập quản trị",
  "auth.lede": "Đăng nhập để quản lý trang web.",
  "auth.notConfigured": "Đăng nhập chưa được cấu hình.",
  "auth.expectedRedirect": "Redirect URI dự kiến:",
  "auth.signIn": "Đăng nhập",
  "auth.backToSite": "← Về trang chủ",

  "home.bioTagline":
    "Thích code, ghi chép & sưu tầm phim AI. Chưa nổi tiếng đâu, chỉ đang làm mấy thứ vui vui.",
  "home.sidebarToggle": "Đóng/mở thanh bên",
  "home.collections": "Không gian",
  "home.viewStream": "Bảng tin",
  "home.viewFilms": "Phim AI",
  "home.viewNotes": "Ghi chú công khai",
  "home.viewPlayground": "Góc nghịch ngợm",
  "home.colsLabel": "Số cột",
  "home.colsAuto": "Tự động",
  "home.searchPlaceholder": "Lọc bài viết, liên kết, trích dẫn…",
  "home.surpriseMe": "Ngẫu nhiên",
  "home.shareView": "Chia sẻ góc nhìn",
  "home.shareLink": "Chép link",
  "home.copyQuickLink": "Chép link xem nhanh",
  "home.copySharedView": "Chép link SharedView riêng",
  "home.copyCanonicalLink": "Chép link bài đầy đủ",
  "home.copyQuote": "Chép nội dung trích dẫn",
  "home.copyNote": "Chép nội dung ghi chú",
  "home.copyExternal": "Chép liên kết ngoài",
  "home.activityShow": "Xem lịch hoạt động",
  "home.activityHide": "Thu gọn lịch",
  "home.spotlightShow": "Hiện nổi bật",
  "home.spotlightHide": "Ẩn nổi bật",
  "home.featuredFilm": "Phim AI nổi bật",
  "home.quoteSpark": "Trích dẫn ngẫu nhiên",
  "home.shuffle": "Đổi câu",
  "home.playgroundSpot": "Góc tương tác",
  "home.openPlayground": "Mở góc nghịch →",
  "home.watchFilm": "Xem phim",
  "home.quickRead": "Đọc nhanh",
  "home.openFullPage": "Mở trang đầy đủ",
  "home.prevItem": "Trước",
  "home.nextItem": "Tiếp",
  "home.closeDrawer": "Đóng",
  "home.protectedNote": "Nội dung này có mật khẩu. Hãy mở trang đầy đủ để nhập mật khẩu.",
  "home.commentsCount": "{count} bình luận",
  "home.minRead": "{min} phút đọc",
  "home.filmsSubtitle":
    "Bộ sưu tập và chia sẻ những phim ngắn AI hay từ YouTube, Facebook và khắp nơi.",
  "home.allModels": "Tất cả",
  "home.director": "Nguồn",
  "home.notesSubtitle": "Những ghi chú nhanh và mảnh vườn số được chia sẻ công khai.",
  "home.notesEmpty": "Chưa có ghi chú công khai nào. Ghé lại sau nhé!",
  "home.pinned": "Đã ghim",
  "home.playgroundTitle": "Góc nghịch & Thử nghiệm",
  "home.playgroundSubtitle":
    "Đồ chơi tương tác, tạo thẻ trích dẫn chia sẻ và các dự án nhỏ của Brian.",
  "home.quoteStudio": "Studio Thẻ Trích Dẫn",
  "home.quoteThemePaper": "Giấy ấm",
  "home.quoteThemeInk": "Mực tối",
  "home.quoteThemeCoral": "San hô",
  "home.serendipityTitle": "Vòng quay khám phá",
  "home.serendipityDesc":
    "Đang chán? Thử vận may để mở ngẫu nhiên một bài viết, link hay, trích dẫn hoặc phim AI.",
  "home.rollGem": "Quay ngay một món hay",
  "home.projectsTitle": "Dự án & Góc hay",
  "home.projectVietCoTuongDesc":
    "Nền tảng chơi cờ tướng trực tuyến với bàn cờ có thể chia sẻ và nhúng.",
  "home.projectAnhPwTitle": "Góc số anh.pw",
  "home.projectAnhPwDesc":
    "Không gian tự host bằng Astro + Svelte 5 + Postgres để viết, ghi chú và lưu phim AI.",
  "home.visit": "Mở trang ↗",
  "home.interactive": "Tương tác",
  "home.colophon": "Thông tin & Phím tắt",
  "home.shortcuts": "Phím tắt",
  "home.filterTags": "Lọc thẻ…",
  "home.noMatchingTags": "Không thấy thẻ nào",
  "home.loadingItem": "Đang tải…",
  "home.itemNotFound": "Không tải được nội dung này.",

  "toast.copiedPageLink": "Đã chép link trang!",
  "toast.copiedSiteLink": "Đã chép link trang chủ!",
  "toast.copiedPostLink": "Đã chép link bài viết!",
  "toast.copiedNoteLink": "Đã chép link ghi chú!",
  "toast.copiedQuoteLink": "Đã chép link trích dẫn!",
  "toast.copiedQuoteText": "Đã chép nội dung trích dẫn!",
  "toast.copiedExternalLink": "Đã chép liên kết ngoài!",
  "toast.copiedFilmLink": "Đã chép link phim AI!",
  "toast.copiedQuickLink": "Đã chép link xem nhanh!",
  "toast.copiedSharedView": "Đã chép link SharedView!",
  "toast.copiedFullPageLink": "Đã chép link trang đầy đủ!",
  "toast.copiedNoteText": "Đã chép nội dung ghi chú!",
  "toast.copiedTitleAndLink": "Đã chép tiêu đề & link bài!",
  "toast.copiedProjectLink": "Đã chép link dự án!",

  "life.navLabel": "Cuộc đời",
  "life.title": "Lịch Cuộc Đời",
  "life.loading": "Đang tải Lịch Cuộc Đời…",
  "life.eyebrow": "Memento Mori · Personal OS",
  "life.setupTitle": "Thiết lập Lịch Cuộc Đời",
  "life.settingsTitle": "Cài đặt Lịch Cuộc Đời",
  "life.setupSub":
    "Hình dung toàn bộ cuộc đời dưới dạng ma trận năm, tháng, tuần, ngày — kết nối trực tiếp với ghi chú, nhật ký, mục tiêu và các mối quan hệ.",
  "life.close": "Đóng",
  "life.birthDate": "Ngày sinh",
  "life.expectedLifespan": "Tuổi thọ kỳ vọng (năm)",
  "life.defaultZoom": "Mức phóng mặc định",
  "life.zoomYearsOption": "Năm ({count} ô)",
  "life.zoomMonthsOption": "Tháng ({count} ô)",
  "life.zoomWeeksOption": "Tuần (~{count} ô)",
  "life.mottoLabel": "Châm ngôn sống (tùy chọn)",
  "life.mottoPlaceholder": "vd: Bốn nghìn tuần — hãy sống có chủ đích.",
  "life.saving": "Đang lưu…",
  "life.saveChanges": "Lưu thay đổi",
  "life.createCalendar": "Tạo Lịch Cuộc Đời",
  "life.exportSvg": "Xuất SVG",
  "life.exportPng": "Xuất PNG",
  "life.settings": "Cài đặt",
  "life.lived": "đã sống",
  "life.ahead": "phía trước",
  "life.yearsLeft": "còn {count} năm",
  "life.currentAge": "Tuổi hiện tại",
  "life.ofYears": "trên {count} năm",
  "life.weeks": "Số tuần",
  "life.days": "Số ngày",
  "life.remaining": "còn {count}",
  "life.storyAndBucket": "Cột mốc & Bucket List",
  "life.chaptersCount": "{count} chương",
  "life.peopleCount": "{count} người",
  "life.tabGrid": "Lưới Cuộc Đời",
  "life.tabStory": "Giai đoạn & Cột mốc",
  "life.tabBucket": "Bucket List",
  "life.tabPeople": "Thời gian bên người thân",
  "life.zoomYears": "Năm ({count})",
  "life.zoomMonths": "Tháng ({count})",
  "life.zoomWeeks": "Tuần ({count})",
  "life.zoomDays": "Ngày ({count})",
  "life.crumbLife": "Cuộc đời ({count}n)",
  "life.ageLabel": "{age} tuổi",
  "life.heatToggle": "Nhiệt Ghi chú & Nhật ký",
  "life.addMilestoneBtn": "+ Cột mốc",
  "life.pinMilestoneTitle": "Ghim cột mốc cuộc đời",
  "life.cancel": "Hủy",
  "life.milestonePlaceholder": "vd: Tốt nghiệp đại học, Ra mắt sản phẩm đầu tiên…",
  "life.pin": "Ghim",
  "life.legendPast": "Đã qua",
  "life.legendPresent": "Hiện tại",
  "life.legendFuture": "Tương lai",
  "life.legendMilestone": "Cột mốc",
  "life.legendActivity": "Ghi chú / Nhật ký",
  "life.hintYears": "Nhấn vào một năm để xem chi tiết · Nhấn đúp để phóng to 12 tháng của năm đó.",
  "life.hintMonths":
    "Mỗi ô = 1 tháng cuộc đời. Di chuột để xem nhanh, nhấn để kiểm tra, nhấn đúp để mở các ngày của tháng.",
  "life.hintWeeks":
    "Mỗi hàng = 1 năm tuổi (52 tuần). Di chuột để xem nhanh, nhấn để kiểm tra, nhấn đúp để mở các ngày của tháng.",
  "life.hintDays":
    "Tất cả từng ngày trong cuộc đời. Di chuột để xem nhanh, nhấn để kiểm tra, nhấn đúp để mở tháng đó.",
  "life.modeAll": "Cả đời ({count})",
  "life.modeFocusedYear": "Theo năm (12)",
  "life.modeFocusedMonth": "Theo tháng",
  "life.prev": "← Trước",
  "life.next": "Sau →",
  "life.jumpToday": "Về hôm nay",
  "life.zoomIntoMonths": "Phóng to Tháng →",
  "life.zoomIntoDays": "Phóng to Ngày →",
  "life.notesCount": "Ghi chú ({count})",
  "life.openJournal": "Mở Nhật ký",
  "life.chaptersHeading": "Giai đoạn cuộc đời",
  "life.milestonesHeading": "Cột mốc ({count})",
  "life.pinHere": "+ Ghim tại đây",
  "life.noMilestonesPeriod": "Chưa có cột mốc nào trong giai đoạn này.",
  "life.journalHeading": "Nhật ký",
  "life.goalsHeading": "Mục tiêu trong giai đoạn",
  "life.chaptersDesc":
    "Tô màu các chương của cuộc đời trên lưới (vd: Tuổi thơ, Đại học, Khởi nghiệp).",
  "life.chapterTitlePlaceholder": "Tên giai đoạn (vd: Đại học, Sài Gòn)",
  "life.start": "Bắt đầu",
  "life.endBlankOngoing": "Kết thúc (trống = đang tiếp diễn)",
  "life.chapterDescPlaceholder": "Mô tả ngắn (tùy chọn)",
  "life.addChapter": "Thêm giai đoạn",
  "life.updateChapter": "Cập nhật giai đoạn",
  "life.noChapters": "Chưa có giai đoạn nào. Hãy thêm chương đầu tiên ở trên.",
  "life.present": "Hiện tại",
  "life.edit": "Sửa",
  "life.delete": "Xóa",
  "life.milestonesDesc":
    "Ghim các ngày đáng nhớ — chúng sẽ hiện thành ngôi sao vàng trên Lưới Cuộc Đời.",
  "life.milestoneTitlePlaceholder": "Tên cột mốc",
  "life.date": "Ngày",
  "life.category": "Phân loại",
  "life.notePlaceholder": "Cảm nghĩ hoặc ghi chú (tùy chọn)",
  "life.pinMilestone": "Ghim cột mốc",
  "life.updateMilestone": "Cập nhật cột mốc",
  "life.noMilestones": "Chưa ghim cột mốc nào.",
  "life.bucketTitle": "Bucket List Cuộc Đời",
  "life.bucketDesc":
    "Những điều muốn trải nghiệm trước khi thời gian trôi qua. Đánh dấu hoàn thành sẽ tự động ghim lên Lưới Cuộc Đời.",
  "life.openActiveGoals": "Mở Mục tiêu →",
  "life.bucketPlaceholder": "vd: Ngắm cực quang, Viết một cuốn sách, Leo Dolomites…",
  "life.add": "Thêm",
  "life.adding": "Đang thêm…",
  "life.all": "Tất cả",
  "life.noBucketItems": "Chưa có mục nào trong phân loại này.",
  "life.completedOn": "Hoàn thành {date}",
  "life.peopleTitle": "Thời gian bên người thân",
  "life.peopleDesc":
    "Ước tính thời gian và số lần gặp còn lại với người thân yêu, tự tính từ năm sinh & tần suất liên lạc trong mục Mối quan hệ.",
  "life.managePeople": "Quản lý Mối quan hệ →",
  "life.allCircles": "Tất cả vòng",
  "life.assumedLifespan": "Tuổi thọ giả định:",
  "life.noPeople":
    "Chưa có ai có năm sinh trong vòng này. Hãy thêm năm sinh ở mục Mối quan hệ để xem thời gian còn lại.",
  "life.goPeopleHub": "Đến Mối quan hệ",
  "life.yearsLeftLabel": "năm còn lại",
  "life.weeksLeftLabel": "tuần còn lại",
  "life.visitsLabel": "lần gặp (mỗi {days} ngày)",
  "life.statePast": "đã qua",
  "life.stateCurrent": "hiện tại",
  "life.stateFuture": "tương lai",
  "life.dayOfLife": "Ngày thứ #{day} của cuộc đời",
  "life.beforeBirth": "Trước ngày sinh",
  "life.weekOfLife": "Tuần #{week} · {start} → {end}",
  "life.monthOfLife": "{age} tuổi · Tháng #{month}",
  "life.catPersonal": "Cá nhân",
  "life.catEducation": "Học tập",
  "life.catCareer": "Sự nghiệp",
  "life.catFamily": "Gia đình",
  "life.catTravel": "Du lịch",
  "life.catHealth": "Sức khỏe",
  "life.catCreative": "Sáng tạo",

  "lunar.navLabel": "Âm lịch",
  "lunar.openAria": "Mở lịch âm và công cụ đổi lịch",
  "lunar.openTitle": "Lịch âm và đổi lịch (Alt+L)",
  "lunar.toggleDatesTitle": "Hiện ngày âm lịch",
  "lunar.title": "Lịch âm & Đổi lịch",
  "lunar.tzBadge": "Âm lịch Việt Nam · UTC+7",
  "lunar.closeAria": "Đóng tra cứu lịch âm",
  "lunar.closeTitle": "Đóng (Esc)",
  "lunar.conversionDirectionAria": "Chiều đổi lịch",
  "lunar.modeSolarToLunar": "Dương → Âm",
  "lunar.modeLunarToSolar": "Âm → Dương",
  "lunar.solarDate": "Ngày dương lịch",
  "lunar.stepDateAria": "Đổi ngày",
  "lunar.prevDay": "Ngày trước",
  "lunar.prev": "‹ Trước",
  "lunar.today": "Hôm nay",
  "lunar.next": "Sau ›",
  "lunar.nextDay": "Ngày sau",
  "lunar.lunarDay": "Ngày ÂL",
  "lunar.lunarMonth": "Tháng ÂL",
  "lunar.lunarYear": "Năm ÂL",
  "lunar.dayOption": "Ngày {day}",
  "lunar.dayOptionNamed": "{day} ({name})",
  "lunar.dayOptionNamedShort": "{day} ({name}, tháng thiếu)",
  "lunar.monthOption": "{month} ({name})",
  "lunar.yearValue": "{year} ({name})",
  "lunar.decadeRange": "{start}–{end}",
  "lunar.pickDecade": "Chọn thập niên",
  "lunar.pickYear": "Chọn năm",
  "lunar.backToDecades": "Về thập niên",
  "lunar.leapMonth": "Tháng nhuận",
  "lunar.leapHint": "Năm {year} nhuận tháng {month}",
  "lunar.noLeapHint": "Năm {year} không có tháng nhuận",
  "lunar.yearRangeError": "Nhập năm âm lịch từ {min} đến {max}.",
  "lunar.shortMonthError": "{month} năm {year} là tháng thiếu (chỉ có 29 ngày).",
  "lunar.invalidDate": "Ngày âm lịch không hợp lệ.",
  "lunar.chooseDay29": "Chọn ngày 29",
  "lunar.almanacAria": "Chi tiết lịch ngày",
  "lunar.solarEyebrow": "Dương lịch",
  "lunar.lunarEyebrow": "Âm lịch",
  "lunar.lunarAbbr": "ÂL",
  "lunar.leapTag": "Nhuận",
  "lunar.mung1": "Mùng 1",
  "lunar.ram": "Rằm",
  "lunar.monthFull": "Đủ",
  "lunar.monthShort": "Thiếu",
  "lunar.yearOf": "Năm {name}",
  "lunar.dayCanChi": "Ngày:",
  "lunar.monthCanChi": "Tháng:",
  "lunar.tietKhi": "Tiết khí:",
  "lunar.sunrise": "Mặt trời mọc:",
  "lunar.sunset": "Mặt trời lặn:",
  "lunar.sunPlace": "TP. Hồ Chí Minh",
  "lunar.hoangDao": "Giờ Hoàng Đạo (6 khung giờ)",
  "lunar.upcomingAria": "Các mốc âm lịch sắp tới",
  "lunar.upcomingHeading": "Sắp tới",
  "lunar.nextYearsAria": "Các năm tới",
  "lunar.nextYearsHeading": "Tra cứu 5 năm · {label}",
  "lunar.selectValidDate": "Chọn ngày âm lịch hợp lệ để xem các năm tới.",
  "lunar.weekend": "Cuối tuần",
  "lunar.adjustedDay": "29 ÂL",
  "lunar.jumpCalendarTitle": "Nhảy tới {date} trên Lịch",
  "lunar.openInCalendarAria": "Mở {title} trên Lịch",
  "lunar.calJump": "Lịch ↗",
  "lunar.openInCalendar": "Mở trên Lịch",
  "lunar.openInTimeline": "Mở trên dòng thời gian",
  "lunar.createNote": "+ Ghi chú / Nhắc vào ngày này",
  "lunar.tomorrow": "Ngày mai",
  "lunar.yesterday": "Hôm qua",
  "lunar.inDays": "sau {count} ngày",
  "lunar.daysAgo": "{count} ngày trước",
  "lunar.inDaysShort": "sau {count} ngày",
  "lunar.month1": "Tháng Giêng",
  "lunar.month12": "Tháng Chạp",
  "lunar.monthN": "Tháng {n}",
  "lunar.monthLeap": "{month} nhuận",
  "lunar.mung1Of": "Mùng 1 {month}",
  "lunar.ramOf": "Rằm {month}",
  "lunar.holidayTet1": "Mùng 1 Tết Nguyên Đán",
  "lunar.holidayTet2": "Mùng 2 Tết",
  "lunar.holidayTet3": "Mùng 3 Tết",
  "lunar.holidayLantern": "Tết Nguyên Tiêu (Rằm tháng Giêng)",
  "lunar.holidayColdFood": "Tết Hàn Thực",
  "lunar.holidayHungKings": "Giỗ Tổ Hùng Vương",
  "lunar.holidayVesak": "Lễ Phật Đản",
  "lunar.holidayDoanNgo": "Tết Đoan Ngọ",
  "lunar.holidayVuLan": "Lễ Vu Lan (Rằm tháng Bảy)",
  "lunar.holidayMidAutumn": "Tết Trung Thu",
  "lunar.holidayKitchenGods": "Ông Công Ông Táo",
  "lunar.holidayGiaoThua": "Giao Thừa (Tất Niên)",

  "quick.navLabel": "Nhanh",
  "quick.openAria": "Mở bảng nhanh. DeepSeek đang {status}, còn {remaining}",
  "quick.openTitle": "{status} · còn {remaining} (Q)",
  "quick.title": "Bảng nhanh",
  "quick.subtitle": "Kéo tiện ích để sắp xếp, hoặc tuỳ chỉnh bảng.",
  "quick.closeAria": "Đóng bảng nhanh",
  "quick.closeTitle": "Đóng (Esc)",
  "quick.now": "Bây giờ",
  "quick.deepseek": "DeepSeek",
  "quick.peak": "Cao điểm",
  "quick.offpeak": "Thấp điểm",
  "quick.endsIn": "Cao điểm kết thúc sau {remaining}",
  "quick.startsIn": "Cao điểm bắt đầu sau {remaining}",
  "quick.reasonPeak": "Khung giờ cao điểm ngày thường. Giá token gấp đôi giờ thấp điểm.",
  "quick.reasonWeekend": "Cuối tuần. DeepSeek tính cả ngày theo giá thấp điểm.",
  "quick.reasonHoliday": "{holiday}. Ngày lễ Trung Quốc được tính thấp điểm cả ngày.",
  "quick.reasonHolidayGeneric": "Ngày lễ Trung Quốc. Thấp điểm cả ngày.",
  "quick.reasonOutside": "Ngoài khung giờ cao điểm ngày thường.",
  "quick.todayWindows": "Hôm nay theo giờ Việt Nam: {windows}",
  "quick.noPeakToday": "Hôm nay không có khung cao điểm.",
  "quick.beijingNow": "Giờ Bắc Kinh hiện tại: {time}",
  "quick.unverified": "Chưa có lịch nghỉ lễ cho năm này. Khung giờ ngày thường vẫn áp dụng.",
  "quick.flash": "deepseek-flash",
  "quick.pro": "deepseek-v4-pro",
  "quick.perMillion": "USD / 1 triệu",
  "quick.cacheHit": "Input cache hit",
  "quick.cacheMiss": "Input cache miss",
  "quick.output": "Output",
  "quick.pricingLink": "Mở bảng giá DeepSeek",
  "quick.comingUp": "Sắp tới (7 ngày)",
  "quick.comingUpEmpty": "Không có lịch hẹn, sự kiện hay sinh nhật trong 7 ngày tới.",
  "quick.comingUpLoading": "Đang tải nhắc việc…",
  "quick.notes": "Ghi chú",
  "quick.notesTotal": "Tất cả",
  "quick.pinned": "Ghim",
  "quick.tasks": "Việc",
  "quick.trash": "Thùng rác",
  "quick.openLunar": "Mở lịch âm",
  "quick.openPeople": "Mở People",
  "quick.moreComing": "Còn {count} mục",
  "quick.today": "Hôm nay",
  "quick.tomorrow": "Ngày mai",
  "quick.until": "đến {date}",
  "quick.customize": "Tuỳ chỉnh",
  "quick.done": "Xong",
  "quick.addWidgets": "Thêm tiện ích",
  "quick.allShown": "Mọi tiện ích đều đã có trên bảng.",
  "quick.reset": "Đặt lại bố cục",
  "quick.emptyBoard": "Bảng đang trống. Bấm Tuỳ chỉnh để thêm tiện ích.",
  "quick.removeWidget": "Bỏ {name}",
  "quick.moveWidget": "Di chuyển {name}. Kéo hoặc dùng phím mũi tên.",
  "quick.moved": "{name}: vị trí {position} trên {total}",
  "quick.sizeOf": "Kích thước {name}",
  "quick.size.small": "Nhỏ",
  "quick.size.wide": "Rộng",
  "quick.size.tall": "Cao",
  "quick.size.large": "Lớn",
  "quick.widget.clock": "Đồng hồ",
  "quick.widget.lunar": "Âm lịch",
  "quick.widget.deepseek": "Giá DeepSeek",
  "quick.widget.upcoming": "7 ngày tới",
  "quick.widget.capture": "Ghi nhanh",
  "quick.widget.tasks": "Việc cần làm",
  "quick.widget.goals": "Mục tiêu",
  "quick.widget.pinned": "Ghi chú ghim",
  "quick.widget.stats": "Thống kê",
  "quick.widget.spaces": "Không gian",
  "quick.open": "Mở",
  "quick.capturePlaceholder": "Ghi lại kẻo quên…",
  "quick.captureSave": "Lưu ghi chú",
  "quick.captureSaved": "Đã lưu thành ghi chú riêng tư",
  "quick.captureFailed": "Chưa lưu được. Nội dung vẫn còn ở đây.",
  "quick.tasksEmpty": "Không còn việc nào.",
  "quick.goalsEmpty": "Chưa có mục tiêu nào đang chạy.",
  "quick.pinnedEmpty": "Ghim một ghi chú để giữ ở đây.",
  "quick.spacesEmpty": "Chưa có không gian nào.",
  "quick.loading": "Đang tải…",
  "quick.loadFailed": "Không tải được.",
  "quick.retry": "Thử lại",
  "quick.goodHours": "Giờ tốt",
  "quick.inDays": "còn {count} ngày",
  "quick.holiday.newYear": "Tết Dương lịch",
  "quick.holiday.springFestival": "Tết Nguyên Đán Trung Quốc",
  "quick.holiday.qingming": "Thanh minh",
  "quick.holiday.laborDay": "Quốc tế Lao động",
  "quick.holiday.dragonBoat": "Tết Đoan Ngọ",
  "quick.holiday.midAutumn": "Tết Trung Thu",
  "quick.holiday.nationalDay": "Quốc khánh Trung Quốc",

  // Public home redesign: intro, stream states, footer
  "nav.now": "Dạo này",
  "nav.shelf": "Kệ sách",
  "nav.ask": "Hỏi đáp",
  "nav.rss": "Nguồn RSS",
  "footer.sectionSite": "Trang này",
  "footer.sectionMore": "Thêm",
  "footer.backToTop": "Lên đầu trang",
  "home.introTitle": "Chào bạn, mình là Brian Cao.",
  "home.introLede":
    "Mình {code}, {notes} và {films}. Chưa nổi tiếng đâu, chỉ đang làm mấy thứ vui vui.",
  "home.introLede.code": "viết code",
  "home.introLede.notes": "ghi chép công khai",
  "home.introLede.films": "sưu tầm phim AI",
  "home.waysLabel": "Đi đâu tiếp",
  "home.feedHint": "Theo dõi bài mới bằng trình đọc RSS",
  "home.pulseLabel": "Nhịp đăng bài, {weeks} tuần qua",
  "home.pulseTotal": "{count} mục công khai",
  "home.pulseLatest": "mới nhất {date}",
  "home.pulseWeek": "Tuần {date}: {count} mục",
  "home.featuredTitle": "Nổi bật",
  "home.allFilms": "Tất cả {count} phim",
  "home.calendar": "Lịch",
  "home.calendarHint": "Chọn một ngày để xem những gì đã đăng hôm đó.",
  "home.allTags": "Trang thẻ",
  "home.noTagsYet": "Chưa có thẻ nào.",
  "home.clearAll": "Bỏ hết bộ lọc",
  "home.browseAll": "Xem tất cả",
  "home.emptyFilteredTitle": "Không có mục nào khớp bộ lọc",
  "home.emptyFilteredBody": "Thử từ khoá khác, bỏ bớt bộ lọc, hoặc quay lại toàn bộ bảng tin.",
  "home.emptyTypeTitle": "Chưa có gì ở đây",
  "home.emptyTypeBody":
    "Loại này chưa có bài công khai nào. Phần còn lại của bảng tin vẫn ở ngay bên cạnh.",
  "home.emptyAllTitle": "Chưa có bài nào được đăng",
  "home.emptyAllBody": "Ghé lại sau nhé, hoặc theo dõi RSS để biết khi có bài đầu tiên.",
  "home.endOfFeed": "Hết rồi, tổng cộng {count} mục.",
  "home.backToTop": "Lên đầu trang",
  "home.typeDesc.post": "Cập nhật ngắn và suy nghĩ thoáng qua",
  "home.typeDesc.article": "Những bài viết dài, viết cho ra đầu ra đuôi",
  "home.typeDesc.image": "Ảnh chụp và những thứ đã thấy",
  "home.typeDesc.code": "Đoạn code đáng giữ lại",
  "home.typeDesc.video": "Video đáng xem",
}

/** Core keys above plus the per-feature catalogues in `./modules/<feature>.ts`. */
export type Messages = CoreMessages & ModuleMessages

/** Compile-time guard: a module key may not reuse a core key (it would silently replace it). */
export const MODULE_KEYS_ARE_UNIQUE: keyof CoreMessages & keyof ModuleMessages extends never
  ? true
  : never = true

export const MESSAGES: Record<Locale, Messages> = {
  en: { ...en, ...MODULE_MESSAGES.en },
  zh: { ...zh, ...MODULE_MESSAGES.zh },
  vi: { ...vi, ...MODULE_MESSAGES.vi },
}

export type MessageKey = keyof Messages
