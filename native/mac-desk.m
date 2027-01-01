// What the pets have to know about the desktop: the Dock and its icons, windows, full screen, sound.
// It runs in a process of its own (mac-hook <pid> --desk), because asking the Dock for its icons may take a while.
//
// To the app, one JSON object per line. Places are [x, y, width, height] in points from the top left of the main screen.
//   {"t":"desk","screens":[{"at":[..],"work":[..],"bar":[..]|null,"edge":"bottom","autohide":false,"icons":[[..],..],"exact":false,"full":false}]}
//   {"t":"windows","list":[[id,x,y,w,h,solid],..]}   from front to back; solid = something a pet can stand on
//   {"t":"track","id":1,"at":[..]}   {"t":"lost","id":1}
//   {"t":"sound","level":0.5}        there is no loudness here, only whether something plays
//   {"t":"ax","allowed":true}        may the icons of the Dock be read exactly?
// From the app: TRACK <id> | UNTRACK | AX_REQUEST | QUIT
//
// Windows come without their titles, and nothing is captured, so no permission is needed. The Dock's icons are worked out
// from its settings; only after AX_REQUEST, when the user has allowed "Accessibility", they are read one by one.
#import "mac-common.h"
#import <ApplicationServices/ApplicationServices.h>
#import <CoreAudio/CoreAudio.h>
#import <dlfcn.h>
#import <sys/sysctl.h>

static NSString *place(CGRect r) {
    return [NSString stringWithFormat:@"[%.0f,%.0f,%.0f,%.0f]", r.origin.x, r.origin.y, r.size.width, r.size.height];
}

// The same thing twice is said once.
static NSMutableDictionary *gLast;
static void sayOnce(NSString *kind, NSString *json) {
    if (!gLast) gLast = [NSMutableDictionary dictionary];
    if ([gLast[kind] isEqualToString:json]) return;
    gLast[kind] = json;
    sayLine(json);
}

// AppKit counts from the bottom of the main screen, everything else from its top.
static CGRect flipped(NSRect r) {
    CGFloat top = NSMaxY(NSScreen.screens.firstObject.frame);
    return CGRectMake(r.origin.x, top - NSMaxY(r), r.size.width, r.size.height);
}

// ---------------------------------------------------------------- windows
typedef struct {
    uint32_t id;
    int layer;
    CGRect at;
    BOOL solid;
} Win;

enum { MOST = 60 };
typedef struct {
    Win list[MOST];
    int count;
    CGRect menus[16]; // the menu bars one can see, one for each screen
    int menuCount;
} Look;

static Look lookAtWindows(void) {
    Look look = {.count = 0, .menuCount = 0};
    NSArray *all = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
    int menuLayer = CGWindowLevelForKey(kCGMainMenuWindowLevelKey);
    for (NSDictionary *w in all) {
        CGRect at;
        if (!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)w[(id)kCGWindowBounds], &at)) continue;
        int layer = [w[(id)kCGWindowLayer] intValue];
        pid_t pid = [w[(id)kCGWindowOwnerPID] intValue];
        if (pid == gParent || pid == getpid()) continue;
        NSString *owner = w[(id)kCGWindowOwnerName];
        if ([owner isEqualToString:@"Window Server"]) {
            if (layer == menuLayer && at.size.width > 400 && look.menuCount < 16) look.menus[look.menuCount++] = at;
            continue;
        }
        // Below: the desktop. Above: the Dock, the menu bar and what other programs lay over everything.
        if (layer < 0 || layer >= CGWindowLevelForKey(kCGDockWindowLevelKey) || [owner isEqualToString:@"Dock"]) continue;
        if ([w[(id)kCGWindowAlpha] doubleValue] < 0.1 || at.size.width < 40 || at.size.height < 40 || look.count >= MOST) continue;
        look.list[look.count++] = (Win){[w[(id)kCGWindowNumber] unsignedIntValue], layer, at, layer == 0 && at.size.width >= 120 && at.size.height >= 60};
    }
    return look;
}

static BOOL isFull(CGRect screen, const Look *look) {
    BOOL menu = NO;
    for (int i = 0; i < look->menuCount; i++) menu |= CGRectIntersectsRect(look->menus[i], CGRectInset(screen, 4, 1));
    BOOL byItself = [NSUserDefaults.standardUserDefaults boolForKey:@"_HIHideMenuBar"]; // the user has the menu bar hide
    NSApplicationPresentationOptions now = NSApp.currentSystemPresentationOptions;
    BOOL said = (now & (NSApplicationPresentationFullScreen | NSApplicationPresentationHideMenuBar)) != 0;
    for (int i = 0; i < look->count; i++) {
        CGRect at = look->list[i].at, on = CGRectIntersection(at, screen);
        if (on.size.width * on.size.height * 7 < screen.size.width * screen.size.height) continue; // a small one in front of a film
        // Beside a notch a full screen begins a little lower.
        BOOL covers = at.size.width >= screen.size.width - 2 && CGRectGetMaxY(at) >= CGRectGetMaxY(screen) - 2 && at.origin.y <= screen.origin.y + 60;
        return covers && (said || (!menu && !byItself));
    }
    return NO;
}

// ---------------------------------------------------------------- the Dock
static id dockSetting(NSString *key) {
    return CFBridgingRelease(CFPreferencesCopyAppValue((__bridge CFStringRef)key, CFSTR("com.apple.dock")));
}

static pid_t dockPid(void) {
    return [NSRunningApplication runningApplicationsWithBundleIdentifier:@"com.apple.dock"].firstObject.processIdentifier;
}

static BOOL axPlace(AXUIElementRef e, CGRect *out) {
    CFTypeRef p = NULL, s = NULL;
    BOOL ok = AXUIElementCopyAttributeValue(e, kAXPositionAttribute, &p) == kAXErrorSuccess &&
              AXUIElementCopyAttributeValue(e, kAXSizeAttribute, &s) == kAXErrorSuccess && AXValueGetValue(p, kAXValueTypeCGPoint, &out->origin) &&
              AXValueGetValue(s, kAXValueTypeCGSize, &out->size);
    if (p) CFRelease(p);
    if (s) CFRelease(s);
    return ok;
}

static id axValue(AXUIElementRef e, CFStringRef what) {
    CFTypeRef v = NULL;
    return AXUIElementCopyAttributeValue(e, what, &v) == kAXErrorSuccess ? CFBridgingRelease(v) : nil;
}

// The icons as the Dock itself tells them, when it may be asked.
static NSArray<NSValue *> *exactIcons(CGRect *bar) {
    pid_t pid = dockPid();
    if (!pid || !AXIsProcessTrusted()) return nil;
    AXUIElementRef app = AXUIElementCreateApplication(pid);
    AXUIElementSetMessagingTimeout(app, 1.0);
    NSMutableArray *icons = nil;
    for (id list in axValue(app, kAXChildrenAttribute)) {
        if (![axValue((__bridge AXUIElementRef)list, kAXRoleAttribute) isEqual:(id)kAXListRole]) continue;
        if (!axPlace((__bridge AXUIElementRef)list, bar)) break;
        icons = [NSMutableArray array];
        for (id item in axValue((__bridge AXUIElementRef)list, kAXChildrenAttribute)) {
            CGRect at;
            NSString *kind = axValue((__bridge AXUIElementRef)item, kAXSubroleAttribute);
            if ([kind isEqual:@"AXSeparatorDockItem"] || !axPlace((__bridge AXUIElementRef)item, &at)) continue;
            [icons addObject:[NSValue valueWithRect:NSRectFromCGRect(at)]];
        }
        break;
    }
    CFRelease(app);
    return icons;
}

// Without permission: how many icons there should be, from the Dock's settings and the programs that run.
typedef struct {
    int icons, lines;
} Tiles;

static Tiles countTiles(void) {
    NSMutableSet *apps = [NSMutableSet setWithObject:@"com.apple.finder"];
    Tiles t = {0, 1}; // one line before folders and the bin
    for (NSDictionary *tile in dockSetting(@"persistent-apps")) {
        if (![tile isKindOfClass:NSDictionary.class]) continue;
        NSString *kind = tile[@"tile-type"], *id = tile[@"tile-data"][@"bundle-identifier"];
        if ([kind isEqual:@"spacer-tile"] || [kind isEqual:@"small-spacer-tile"] || [kind isEqual:@"flex-spacer-tile"]) t.icons++;
        else if (id.length) [apps addObject:id.lowercaseString];
        else t.icons++;
    }
    NSMutableSet *more = [NSMutableSet set];
    for (NSRunningApplication *a in NSWorkspace.sharedWorkspace.runningApplications) {
        NSString *id = a.bundleIdentifier.lowercaseString;
        if (a.activationPolicy == NSApplicationActivationPolicyRegular && id && ![apps containsObject:id]) [more addObject:id];
    }
    id recents = dockSetting(@"show-recents");
    if (!recents || [recents boolValue]) {
        for (NSDictionary *tile in dockSetting(@"recent-apps")) {
            NSString *id = [tile isKindOfClass:NSDictionary.class] ? tile[@"tile-data"][@"bundle-identifier"] : nil;
            if (id.length && ![apps containsObject:id.lowercaseString]) [more addObject:id.lowercaseString];
        }
    }
    if (more.count) t.lines++;
    t.icons += (int)(apps.count + more.count + [dockSetting(@"persistent-others") count] + 1); // and the bin
    return t;
}

// tiles: nil, or what countTiles said; the width of an icon's place and of a line, in parts of the icon's size.
static const double kPitch = 1.17, kLine = 0.35, kEnds = 0.25;

static CGRect workedOut(CGRect room, BOOL flat, NSMutableArray *icons) {
    Tiles t = countTiles();
    double size = [dockSetting(@"tilesize") doubleValue];
    double thick = flat ? room.size.height : room.size.width, along = flat ? room.size.width : room.size.height;
    if (size < 16) size = 48;
    size = MIN(size, thick / 1.1);
    double length = size * (t.icons * kPitch + t.lines * kLine + 2 * kEnds);
    if (length > along - 8) { // it makes its icons smaller until they fit
        size *= (along - 8) / length;
        length = along - 8;
    }
    double from = (flat ? CGRectGetMidX(room) : CGRectGetMidY(room)) - length / 2, step = size * kPitch;
    for (int i = 0; i < t.icons; i++) {
        double at = from + size * kEnds + i * step + (i == t.icons - 1 ? t.lines * size * kLine : 0);
        [icons addObject:[NSValue valueWithRect:flat ? NSMakeRect(at, room.origin.y, step, thick) : NSMakeRect(room.origin.x, at, thick, step)]];
    }
    return flat ? CGRectMake(from, room.origin.y, length, thick) : CGRectMake(room.origin.x, from, thick, length);
}

// ---------------------------------------------------------------- all of it
static NSString *gIcons; // of the Dock, as JSON, and where it is, as long as nothing has changed
static CGRect gBar;
static BOOL gExact;
static NSString *gIconsFor;
static double gIconsAt;

static void sayDesk(const Look *look) {
    CFPreferencesAppSynchronize(CFSTR("com.apple.dock"));
    NSString *edge = dockSetting(@"orientation") ?: @"bottom";
    BOOL autohide = [dockSetting(@"autohide") boolValue], flat = ![edge isEqual:@"left"] && ![edge isEqual:@"right"];
    double now = NSProcessInfo.processInfo.systemUptime;
    NSMutableArray *parts = [NSMutableArray array];
    for (NSScreen *s in NSScreen.screens) {
        CGRect at = flipped(s.frame), work = flipped(s.visibleFrame);
        // What the Dock takes from the screen.
        CGRect room = CGRectNull;
        if (!autohide) {
            if (flat && CGRectGetMaxY(at) - CGRectGetMaxY(work) > 8)
                room = CGRectMake(at.origin.x, CGRectGetMaxY(work), at.size.width, CGRectGetMaxY(at) - CGRectGetMaxY(work));
            else if ([edge isEqual:@"left"] && work.origin.x - at.origin.x > 8)
                room = CGRectMake(at.origin.x, work.origin.y, work.origin.x - at.origin.x, work.size.height);
            else if ([edge isEqual:@"right"] && CGRectGetMaxX(at) - CGRectGetMaxX(work) > 8)
                room = CGRectMake(CGRectGetMaxX(work), work.origin.y, CGRectGetMaxX(at) - CGRectGetMaxX(work), work.size.height);
        }
        NSString *bar = @"null", *icons = @"";
        BOOL exact = NO;
        if (!CGRectIsNull(room)) {
            NSString *key = [NSString stringWithFormat:@"%@ %@", place(room), edge];
            NSPoint p = NSEvent.mouseLocation;
            BOOL over = CGRectContainsPoint(CGRectInset(room, -4, -60), flipped(NSMakeRect(p.x, p.y, 0, 0)).origin); // they grow under the pointer
            if (![key isEqual:gIconsFor] || (now - gIconsAt > 1.5 && !over)) {
                CGRect b = CGRectNull;
                NSArray<NSValue *> *list = exactIcons(&b);
                gExact = list.count > 0;
                if (!gExact) {
                    NSMutableArray *guess = [NSMutableArray array];
                    b = workedOut(room, flat, guess);
                    list = guess;
                }
                NSMutableArray *said = [NSMutableArray array];
                for (NSValue *v in list) [said addObject:place(NSRectToCGRect(v.rectValue))];
                gIcons = [said componentsJoinedByString:@","];
                gBar = b;
                gIconsFor = key;
                gIconsAt = now;
            }
            bar = place(gBar);
            icons = gIcons;
            exact = gExact;
        }
        [parts addObject:[NSString stringWithFormat:@"{\"at\":%@,\"work\":%@,\"bar\":%@,\"edge\":\"%@\",\"autohide\":%@,\"icons\":[%@],\"exact\":%@,\"full\":%@}",
                                                    place(at), place(work), bar, edge, autohide ? @"true" : @"false", icons, exact ? @"true" : @"false",
                                                    isFull(at, look) ? @"true" : @"false"]];
    }
    sayOnce(@"desk", [NSString stringWithFormat:@"{\"t\":\"desk\",\"screens\":[%@]}", [parts componentsJoinedByString:@","]]);
}

static void sayWindows(const Look *look) {
    NSMutableArray *list = [NSMutableArray array];
    for (int i = 0; i < look->count; i++) {
        Win w = look->list[i];
        [list addObject:[NSString stringWithFormat:@"[%u,%.0f,%.0f,%.0f,%.0f,%d]", w.id, w.at.origin.x, w.at.origin.y, w.at.size.width, w.at.size.height, w.solid]];
    }
    sayOnce(@"windows", [NSString stringWithFormat:@"{\"t\":\"windows\",\"list\":[%@]}", [list componentsJoinedByString:@","]]);
}

// ---------------------------------------------------------------- the window a pet stands on
static uint32_t gTracked;
static void track(void) {
    if (!gTracked) return;
    const void *ids[1] = {(const void *)(uintptr_t)gTracked};
    CFArrayRef one = CFArrayCreate(NULL, ids, 1, NULL);
    NSArray *told = CFBridgingRelease(CGWindowListCreateDescriptionFromArray(one));
    CFRelease(one);
    NSDictionary *w = told.firstObject;
    CGRect at;
    if (!w || ![w[(id)kCGWindowIsOnscreen] boolValue] || !CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)w[(id)kCGWindowBounds], &at)) {
        sayOnce(@"track", [NSString stringWithFormat:@"{\"t\":\"lost\",\"id\":%u}", gTracked]);
        gTracked = 0;
        return;
    }
    sayOnce(@"track", [NSString stringWithFormat:@"{\"t\":\"track\",\"id\":%u,\"at\":%@}", gTracked, place(at)]);
}

// ---------------------------------------------------------------- sound
static pid_t parentOf(pid_t pid) {
    struct kinfo_proc info = {0};
    size_t size = sizeof(info);
    int ask[4] = {CTL_KERN, KERN_PROC, KERN_PROC_PID, pid};
    return sysctl(ask, 4, &info, &size, NULL, 0) == 0 && size > 0 ? info.kp_eproc.e_ppid : 0;
}

static UInt32 number(AudioObjectID of, AudioObjectPropertySelector what) {
    AudioObjectPropertyAddress a = {what, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    UInt32 v = 0, size = sizeof(v);
    return AudioObjectGetPropertyData(of, &a, 0, NULL, &size, &v) == noErr ? v : 0;
}

static BOOL somethingPlays(void) {
    AudioObjectPropertyAddress list = {kAudioHardwarePropertyProcessObjectList, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    if (AudioObjectHasProperty(kAudioObjectSystemObject, &list)) { // macOS 14: program by program, so our own sounds can be left out
        UInt32 size = 0;
        if (AudioObjectGetPropertyDataSize(kAudioObjectSystemObject, &list, 0, NULL, &size) != noErr || !size) return NO;
        NSMutableData *data = [NSMutableData dataWithLength:size];
        if (AudioObjectGetPropertyData(kAudioObjectSystemObject, &list, 0, NULL, &size, data.mutableBytes) != noErr) return NO;
        const AudioObjectID *ids = data.bytes;
        for (UInt32 i = 0; i < size / sizeof(AudioObjectID); i++) {
            if (!number(ids[i], kAudioProcessPropertyIsRunningOutput)) continue;
            pid_t pid = (pid_t)number(ids[i], kAudioProcessPropertyPID);
            if (pid != gParent && pid != getpid() && (gParent <= 1 || parentOf(pid) != gParent)) return YES;
        }
        return NO;
    }
    AudioObjectID speaker = number(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice);
    return speaker && number(speaker, kAudioDevicePropertyDeviceIsRunningSomewhere);
}

// ----------------------------------------------------------------
static dispatch_source_t every(double seconds, void (^work)(void)) {
    dispatch_source_t t = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_main_queue());
    dispatch_source_set_timer(t, DISPATCH_TIME_NOW, (uint64_t)(seconds * NSEC_PER_SEC), (uint64_t)(seconds * 0.1 * NSEC_PER_SEC));
    dispatch_source_set_event_handler(t, ^{ @autoreleasepool { work(); } });
    dispatch_resume(t);
    return t;
}

static void sayAllowed(void) { sayOnce(@"ax", [NSString stringWithFormat:@"{\"t\":\"ax\",\"allowed\":%@}", AXIsProcessTrusted() ? @"true" : @"false"]); }

int deskMain(void) {
    static NSArray *timers;
    static dispatch_source_t follow;
    leaveWithParent(nil);
    void (^stop)(void) = ^{
        if (follow) dispatch_source_cancel(follow);
        follow = nil;
        gTracked = 0;
    };
    readCommands(^(NSString *line) {
        if ([line hasPrefix:@"TRACK "]) {
            gTracked = (uint32_t)[line substringFromIndex:6].longLongValue;
            [gLast removeObjectForKey:@"track"];
            if (!follow) follow = every(0.016, ^{
                track();
                if (!gTracked) stop();
            });
        } else if ([line isEqualToString:@"UNTRACK"]) {
            stop();
        } else if ([line isEqualToString:@"AX_REQUEST"]) {
            AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef) @{(__bridge id)kAXTrustedCheckOptionPrompt : @YES});
            gIconsAt = 0;
        }
    });
    timers = @[
        every(0.25, ^{
            Look look = lookAtWindows();
            sayWindows(&look);
            sayDesk(&look);
        }),
        every(1.0, ^{
            sayOnce(@"sound", [NSString stringWithFormat:@"{\"t\":\"sound\",\"level\":%@}", somethingPlays() ? @"0.5" : @"0"]);
            sayAllowed();
        })
    ];
    [NSApp run];
    return 0;
}

// ----------------------------------------------------------------
void deskSelfTest(void) {
    Look look = lookAtWindows();
    printf("      %d windows, %d menu bars\n", look.count, look.menuCount);
    for (int i = 0; i < look.count; i++) printf("        #%u layer %d %s%s\n", look.list[i].id, look.list[i].layer, place(look.list[i].at).UTF8String, look.list[i].solid ? " solid" : "");
    printf("      system's presentation options: %lu\n", (unsigned long)NSApp.currentSystemPresentationOptions);
    for (NSString *k in @[ @"orientation", @"autohide", @"tilesize", @"magnification", @"largesize", @"show-recents" ])
        printf("      dock %s = %s\n", k.UTF8String, [[dockSetting(k) description] ?: @"-" UTF8String]);
    Tiles t = countTiles();
    printf("      dock should have %d icons and %d lines\n", t.icons, t.lines);
    for (NSScreen *s in NSScreen.screens) {
        CGRect at = flipped(s.frame), work = flipped(s.visibleFrame);
        NSMutableArray *guess = [NSMutableArray array];
        CGRect bar = workedOut(CGRectMake(at.origin.x, CGRectGetMaxY(work), at.size.width, MAX(1, CGRectGetMaxY(at) - CGRectGetMaxY(work))), YES, guess);
        printf("      screen %s work %s worked out %s\n", place(at).UTF8String, place(work).UTF8String, place(bar).UTF8String);
    }
    CGRect real = CGRectNull;
    NSArray<NSValue *> *icons = exactIcons(&real);
    printf("      the Dock itself says: %s, %d icons\n", icons ? place(real).UTF8String : "(not allowed)", (int)icons.count);
    for (NSValue *v in icons) printf("        %s\n", place(NSRectToCGRect(v.rectValue)).UTF8String);
    for (const char **n = (const char *[]){"CoreDockGetRect", "CoreDockGetContainerRect", "CoreDockGetTileSize", "CoreDockGetOrientationAndPinning", "CoreDockGetAutoHideEnabled", NULL}; *n; n++)
        printf("      %s: %s\n", *n, dlsym(RTLD_DEFAULT, *n) ? "there" : "missing");
    printf("      something plays: %s\n", somethingPlays() ? "yes" : "no");
    sayDesk(&look);
    sayWindows(&look);
    fflush(stdout);
    usleep(200000);
}
