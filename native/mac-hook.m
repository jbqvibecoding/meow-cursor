// MeowCursor's macOS helper: what the mouse does, and hiding the system's pointer.
//
// It asks for no permission. An event tap would need "Input Monitoring", and where that is missing it may be created and
// then stay silent. So the place of the pointer, its buttons and the event counters of the system are read many times a
// second instead; AppKit's monitors, which hand mouse events of other apps to anybody, only make that quicker.
// Which key is pressed cannot be seen this way, only that one was.
//
// To the app (stdout):
//   READY
//   M x y            pointer, in points from the top left of the main screen
//   D button x y     0 left, 1 right, 2 middle
//   U button x y
//   W amount x y     120 = one notch up
//   V up|down|mute level
//   K                some key was pressed
//   C normal|hand|ibeam|resize|cross
// From the app (stdin):
//   CURSOR_HIDE | CURSOR_RESTORE | CURSOR_FORCE_RESTORE | QUIT
#import "mac-common.h"
#import <AudioToolbox/AudioToolbox.h>
#import <CoreAudio/CoreAudio.h>
#import <dlfcn.h>

// ---------------------------------------------------------------- shared with mac-desk.m
pid_t gParent = 0;

void sayLine(NSString *line) {
    static dispatch_queue_t out;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ out = dispatch_queue_create("out", DISPATCH_QUEUE_SERIAL); });
    NSData *d = [[line stringByAppendingString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding];
    dispatch_async(out, ^{
        fwrite(d.bytes, 1, d.length, stdout);
        fflush(stdout);
    });
}

static void (^gTidy)(void);
static void leave(void) {
    static BOOL leaving = NO;
    if (leaving) return;
    leaving = YES;
    if (gTidy) gTidy();
    exit(0);
}

void leaveWithParent(void (^tidy)(void)) {
    gTidy = [tidy copy];
    static NSMutableArray *kept;
    kept = [NSMutableArray array];
    signal(SIGPIPE, SIG_IGN);
    for (NSNumber *s in @[ @(SIGTERM), @(SIGINT), @(SIGHUP) ]) {
        signal(s.intValue, SIG_IGN);
        dispatch_source_t d = dispatch_source_create(DISPATCH_SOURCE_TYPE_SIGNAL, s.unsignedLongValue, 0, dispatch_get_main_queue());
        dispatch_source_set_event_handler(d, ^{ leave(); });
        dispatch_resume(d);
        [kept addObject:d];
    }
    if (gParent > 1) {
        dispatch_source_t d = dispatch_source_create(DISPATCH_SOURCE_TYPE_PROC, (uintptr_t)gParent, DISPATCH_PROC_EXIT, dispatch_get_main_queue());
        dispatch_source_set_event_handler(d, ^{ leave(); });
        dispatch_resume(d);
        [kept addObject:d];
        if (kill(gParent, 0) != 0) leave();
    }
}

void readCommands(void (^take)(NSString *line)) {
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
        char line[4096];
        while (fgets(line, sizeof(line), stdin)) {
            NSString *s = [@(line) stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
            if (s.length) dispatch_async(dispatch_get_main_queue(), ^{
                if ([s isEqualToString:@"QUIT"]) leave();
                take(s);
            });
        }
        dispatch_async(dispatch_get_main_queue(), ^{ leave(); }); // the app is gone
    });
}

// ---------------------------------------------------------------- the pointer's picture
typedef int CGSConnectionID;
extern CGSConnectionID _CGSDefaultConnection(void) __attribute__((weak_import));
extern CGError CGSSetConnectionProperty(CGSConnectionID, CGSConnectionID, CFStringRef, CFTypeRef) __attribute__((weak_import));
extern int CGSCurrentCursorSeed(void) __attribute__((weak_import));

static BOOL gWantHidden = NO; // the app draws something in its place
static int gHides = 0;        // how often we have asked the system to hide it; it counts
static NSString *gKind = @"normal";

static boolean_t visibleNow(void) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    return CGCursorIsVisible();
#pragma clang diagnostic pop
}

static void hideArrow(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        // Without this only the app in front may hide the pointer.
        if (_CGSDefaultConnection && CGSSetConnectionProperty) {
            CGSConnectionID me = _CGSDefaultConnection();
            CGSSetConnectionProperty(me, me, CFSTR("SetsCursorInBackground"), kCFBooleanTrue);
        }
    });
    if (CGDisplayHideCursor(kCGDirectMainDisplay) == kCGErrorSuccess) gHides++;
}

static void showArrow(BOOL force) {
    for (int n = MAX(gHides, force ? 4 : 0); n > 0; n--) CGDisplayShowCursor(kCGDirectMainDisplay);
    gHides = 0;
}

// Over text, at edges and on canvases the system's own pointer says more than a pet does, so there it stays.
static void settleArrow(void) {
    BOOL replaced = gWantHidden && ([gKind isEqualToString:@"normal"] || [gKind isEqualToString:@"hand"]);
    if (!replaced) {
        if (gHides) showArrow(NO);
    } else if (!gHides) {
        hideArrow();
    } else if (visibleNow() && gHides < 1000) {
        hideArrow(); // the system has brought it back, after Mission Control for example
    }
}

// The pointer as 16 by 16 greys: the same picture at any size somebody has chosen for it.
enum { SIDE = 16 };
static NSData *pictureOf(NSCursor *c) {
    NSImage *image = c.image;
    if (!image || image.size.width < 1) return nil;
    NSRect all = NSMakeRect(0, 0, image.size.width, image.size.height);
    CGImageRef cg = [image CGImageForProposedRect:&all context:nil hints:nil];
    if (!cg) return nil;
    uint8_t px[SIDE * SIDE * 4] = {0};
    CGColorSpaceRef rgb = CGColorSpaceCreateDeviceRGB();
    CGContextRef g = CGBitmapContextCreate(px, SIDE, SIDE, 8, SIDE * 4, rgb, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(rgb);
    if (!g) return nil;
    CGContextSetInterpolationQuality(g, kCGInterpolationHigh);
    CGContextDrawImage(g, CGRectMake(0, 0, SIDE, SIDE), cg);
    CGContextRelease(g);
    return [NSData dataWithBytes:px length:sizeof(px)];
}

static NSCursor *byName(NSString *name) {
    SEL s = NSSelectorFromString(name);
    if (![NSCursor respondsToSelector:s]) return nil;
    return ((NSCursor * (*)(id, SEL))[NSCursor methodForSelector:s])([NSCursor class], s);
}

static NSString *kindOf(NSCursor *now) {
    static NSArray<NSArray *> *known;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        NSMutableArray *k = [NSMutableArray array];
        NSDictionary *names = @{
            @"normal" : @[ @"arrowCursor", @"contextualMenuCursor", @"dragCopyCursor", @"dragLinkCursor", @"operationNotAllowedCursor" ],
            @"hand" : @[ @"pointingHandCursor", @"openHandCursor", @"closedHandCursor" ],
            @"ibeam" : @[ @"IBeamCursor", @"IBeamCursorForVerticalLayout" ],
            @"cross" : @[ @"crosshairCursor" ],
            @"resize" : @[
                @"resizeLeftRightCursor", @"resizeUpDownCursor", @"resizeLeftCursor", @"resizeRightCursor", @"resizeUpCursor", @"resizeDownCursor",
                @"_windowResizeEastWestCursor", @"_windowResizeNorthSouthCursor", @"_windowResizeNorthEastSouthWestCursor",
                @"_windowResizeNorthWestSouthEastCursor", @"columnResizeCursor", @"rowResizeCursor"
            ]
        };
        for (NSString *kind in names)
            for (NSString *name in names[kind]) {
                NSCursor *c = byName(name);
                NSData *d = c ? pictureOf(c) : nil;
                if (d) [k addObject:@[ kind, d, @(c.image.size.width / c.image.size.height) ]];
            }
        known = k;
    });
    NSData *is = now ? pictureOf(now) : nil;
    if (!is) return @"normal";
    const uint8_t *a = is.bytes;
    double shape = now.image.size.width / now.image.size.height;
    NSString *best = @"normal";
    double least = 26; // mean difference of a channel: anything further off is a picture of its own
    for (NSArray *k in known) {
        const uint8_t *b = [k[1] bytes];
        long sum = 0;
        for (int i = 0; i < SIDE * SIDE * 4; i++) sum += abs((int)a[i] - (int)b[i]);
        double off = (double)sum / (SIDE * SIDE * 4) + 40 * fabs(log(shape / [k[2] doubleValue]));
        if (off < least) {
            least = off;
            best = k[0];
        }
    }
    return best;
}

static void lookAtPointer(void) {
    static int seed = -1;
    if (CGSCurrentCursorSeed) {
        int s = CGSCurrentCursorSeed();
        if (s == seed) return;
        seed = s;
    }
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    NSString *kind = kindOf([NSCursor currentSystemCursor]);
#pragma clang diagnostic pop
    if ([kind isEqualToString:gKind]) return;
    gKind = kind;
    settleArrow();
    sayLine([@"C " stringByAppendingString:kind]);
}

// ---------------------------------------------------------------- the mouse
static const CGEventType kDown[3] = {kCGEventLeftMouseDown, kCGEventRightMouseDown, kCGEventOtherMouseDown};
static uint32_t counter(CGEventType type) { return CGEventSourceCounterForEventType(kCGEventSourceStateCombinedSessionState, type); }

static CGPoint gAt = {-1e6, -1e6};
static NSUInteger gButtons = 0;
static int gSaid[3];
static uint32_t gCount[3], gKeys, gScrolls;
static double gScrolled = 0, gMovedAt = 0, gScrollSeen = 0;

static double seconds(void) { return NSProcessInfo.processInfo.systemUptime; }

static CGPoint pointerNow(void) {
    CGEventRef e = CGEventCreate(NULL);
    CGPoint p = e ? CGEventGetLocation(e) : gAt;
    if (e) CFRelease(e);
    return p;
}

static void button(int b, BOOL down) {
    NSUInteger bit = (NSUInteger)1 << b;
    if (!!(gButtons & bit) == down) return;
    gButtons ^= bit;
    if (down) gSaid[b]++;
    sayLine([NSString stringWithFormat:@"%@ %d %.0f %.0f", down ? @"D" : @"U", b, gAt.x, gAt.y]);
}

static void moved(void) {
    CGPoint p = pointerNow();
    if (fabs(p.x - gAt.x) < 0.5 && fabs(p.y - gAt.y) < 0.5) return;
    gAt = p;
    gMovedAt = seconds();
    sayLine([NSString stringWithFormat:@"M %.0f %.0f", p.x, p.y]);
}

static void scrolled(double amount) {
    gScrolled += amount;
    if (fabs(gScrolled) < 40) return;
    sayLine([NSString stringWithFormat:@"W %.0f %.0f %.0f", gScrolled, gAt.x, gAt.y]);
    gScrolled = 0;
}

static void look(void) {
    moved();
    NSUInteger now = [NSEvent pressedMouseButtons];
    for (int b = 0; b < 3; b++) {
        button(b, (now >> b) & 1);
        // A click shorter than the time between two looks: the system has counted it.
        uint32_t c = counter(kDown[b]);
        int missed = (int)(c - gCount[b]) - gSaid[b];
        if (missed > 0 && !((gButtons >> b) & 1)) {
            button(b, YES);
            button(b, NO);
            missed = 0;
        }
        gCount[b] = c;
        gSaid[b] = missed < 0 ? MIN(-missed, 1) : 0;
    }
    uint32_t keys = counter(kCGEventKeyDown);
    if (keys != gKeys) {
        gKeys = keys;
        sayLine(@"K");
    }
    uint32_t turns = counter(kCGEventScrollWheel);
    if (turns != gScrolls) {
        gScrolls = turns;
        if (seconds() - gScrollSeen > 0.6) scrolled(40); // counted, but nobody has told us which way
    }
    lookAtPointer();
}

static void watchMouse(void) {
    for (int b = 0; b < 3; b++) gCount[b] = counter(kDown[b]);
    gKeys = counter(kCGEventKeyDown);
    gScrolls = counter(kCGEventScrollWheel);

    static id monitor;
    monitor = [NSEvent
        addGlobalMonitorForEventsMatchingMask:NSEventMaskMouseMoved | NSEventMaskLeftMouseDragged | NSEventMaskRightMouseDragged |
                                              NSEventMaskOtherMouseDragged | NSEventMaskLeftMouseDown | NSEventMaskLeftMouseUp |
                                              NSEventMaskRightMouseDown | NSEventMaskRightMouseUp | NSEventMaskOtherMouseDown |
                                              NSEventMaskOtherMouseUp | NSEventMaskScrollWheel
                                      handler:^(NSEvent *e) {
                                          switch (e.type) {
                                              case NSEventTypeScrollWheel:
                                                  gScrollSeen = seconds();
                                                  scrolled(e.scrollingDeltaY * (e.hasPreciseScrollingDeltas ? 3.5 : 40));
                                                  break;
                                              case NSEventTypeLeftMouseDown: moved(); button(0, YES); break;
                                              case NSEventTypeLeftMouseUp: button(0, NO); break;
                                              case NSEventTypeRightMouseDown: moved(); button(1, YES); break;
                                              case NSEventTypeRightMouseUp: button(1, NO); break;
                                              case NSEventTypeOtherMouseDown: moved(); button(2, YES); break;
                                              case NSEventTypeOtherMouseUp: button(2, NO); break;
                                              default: moved(); break;
                                          }
                                      }];

    static dispatch_source_t timer;
    static BOOL quick = YES;
    timer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_main_queue());
    void (^pace)(BOOL) = ^(BOOL fast) {
        uint64_t every = (fast ? 8 : 30) * NSEC_PER_MSEC;
        dispatch_source_set_timer(timer, dispatch_time(DISPATCH_TIME_NOW, (int64_t)every), every, (fast ? 1 : 8) * NSEC_PER_MSEC);
    };
    dispatch_source_set_event_handler(timer, ^{
        @autoreleasepool {
            look();
            static int n = 0;
            if (++n % (quick ? 12 : 4) == 0) settleArrow();
            BOOL fast = seconds() - gMovedAt < 1.0 || gButtons != 0;
            if (fast != quick) {
                quick = fast;
                pace(fast);
            }
        }
    });
    pace(YES);
    dispatch_resume(timer);
}

// ---------------------------------------------------------------- the volume
static AudioObjectID gSpeaker = kAudioObjectUnknown;
static double gLevel = -1;
static BOOL gMuted = NO;

static AudioObjectID speaker(void) {
    AudioObjectPropertyAddress a = {kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    AudioObjectID id = kAudioObjectUnknown;
    UInt32 size = sizeof(id);
    return AudioObjectGetPropertyData(kAudioObjectSystemObject, &a, 0, NULL, &size, &id) == noErr ? id : kAudioObjectUnknown;
}
static const AudioObjectPropertyAddress kLevelAt = {kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioDevicePropertyScopeOutput, kAudioObjectPropertyElementMain};
static const AudioObjectPropertyAddress kMuteAt = {kAudioDevicePropertyMute, kAudioDevicePropertyScopeOutput, kAudioObjectPropertyElementMain};

static BOOL readVolume(double *level, BOOL *muted) {
    Float32 v = 0;
    UInt32 m = 0, size = sizeof(v);
    if (gSpeaker == kAudioObjectUnknown || AudioObjectGetPropertyData(gSpeaker, &kLevelAt, 0, NULL, &size, &v) != noErr) return NO;
    size = sizeof(m);
    if (AudioObjectGetPropertyData(gSpeaker, &kMuteAt, 0, NULL, &size, &m) != noErr) m = 0;
    *level = v;
    *muted = m != 0;
    return YES;
}

static void watchVolume(void) {
    static AudioObjectPropertyListenerBlock changed, other;
    changed = ^(UInt32 n, const AudioObjectPropertyAddress *at) {
        (void)n;
        (void)at;
        double level;
        BOOL muted;
        if (!readVolume(&level, &muted)) return;
        NSString *what = muted != gMuted ? (muted ? @"mute" : @"up") : level > gLevel + 0.002 ? @"up" : level < gLevel - 0.002 ? @"down" : nil;
        if (what && gLevel >= 0) sayLine([NSString stringWithFormat:@"V %@ %.2f", what, muted ? 0 : level]);
        gLevel = level;
        gMuted = muted;
    };
    void (^listen)(void) = ^{
        gSpeaker = speaker();
        gLevel = -1;
        if (!readVolume(&gLevel, &gMuted)) return;
        AudioObjectAddPropertyListenerBlock(gSpeaker, &kLevelAt, dispatch_get_main_queue(), changed);
        AudioObjectAddPropertyListenerBlock(gSpeaker, &kMuteAt, dispatch_get_main_queue(), changed);
    };
    other = ^(UInt32 n, const AudioObjectPropertyAddress *at) {
        (void)n;
        (void)at;
        AudioObjectID now = speaker();
        if (now == gSpeaker) return;
        AudioObjectRemovePropertyListenerBlock(gSpeaker, &kLevelAt, dispatch_get_main_queue(), changed);
        AudioObjectRemovePropertyListenerBlock(gSpeaker, &kMuteAt, dispatch_get_main_queue(), changed);
        listen();
    };
    AudioObjectPropertyAddress a = {kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    AudioObjectAddPropertyListenerBlock(kAudioObjectSystemObject, &a, dispatch_get_main_queue(), other);
    listen();
}

// ---------------------------------------------------------------- what works on this Mac, for CI and for bug reports
static int selfTest(void) {
    int bad = 0;
    void (^check)(NSString *, BOOL, NSString *) = ^(NSString *what, BOOL ok, NSString *more) {
        printf("%s  %s  %s\n", ok ? "ok  " : "FAIL", what.UTF8String, more.UTF8String);
    };
#define CHECK(what, ok, ...) do { BOOL o_ = (ok); if (!o_) bad++; check(what, o_, [NSString stringWithFormat:__VA_ARGS__]); } while (0)
    printf("macOS %s, %s\n", NSProcessInfo.processInfo.operatingSystemVersionString.UTF8String, AXIsProcessTrusted() ? "accessibility allowed" : "accessibility not allowed");
    CGPoint was = pointerNow();
    CGWarpMouseCursorPosition(CGPointMake(200, 200));
    usleep(60000);
    CGPoint a = pointerNow();
    CGWarpMouseCursorPosition(CGPointMake(420, 310));
    usleep(60000);
    CGPoint b = pointerNow();
    CHECK(@"place of the pointer", fabs(a.x - 200) < 2 && fabs(b.x - 420) < 2 && fabs(b.y - 310) < 2, @"%.0f,%.0f then %.0f,%.0f", a.x, a.y, b.x, b.y);
    CHECK(@"buttons", [NSEvent pressedMouseButtons] == 0, @"pressed: %lu", (unsigned long)[NSEvent pressedMouseButtons]);
    printf("      counters: left %u, keys %u, wheel %u\n", counter(kCGEventLeftMouseDown), counter(kCGEventKeyDown), counter(kCGEventScrollWheel));
    boolean_t before = visibleNow();
    hideArrow();
    usleep(50000);
    boolean_t hidden = !visibleNow();
    showArrow(NO);
    usleep(50000);
    CHECK(@"hide the pointer and bring it back", before && hidden && visibleNow(), @"before %d, hidden %d, after %d", before, hidden, visibleNow());
    // A helper that hides the pointer is ended the hard way: the system has to bring the pointer back by itself.
    NSTask *helper = [NSTask new];
    NSPipe *say = [NSPipe pipe];
    helper.executableURL = [NSURL fileURLWithPath:NSProcessInfo.processInfo.arguments[0]];
    helper.arguments = @[ [NSString stringWithFormat:@"%d", getpid()] ];
    helper.standardInput = say;
    helper.standardOutput = [NSFileHandle fileHandleWithNullDevice];
    if ([helper launchAndReturnError:nil]) {
        [say.fileHandleForWriting writeData:[@"CURSOR_HIDE\n" dataUsingEncoding:NSUTF8StringEncoding]];
        for (int i = 0; i < 100 && visibleNow(); i++) usleep(50000);
        hidden = !visibleNow();
        kill(helper.processIdentifier, SIGKILL);
        int waited = 0;
        for (; waited < 3000 && !visibleNow(); waited += 50) usleep(50000);
        CHECK(@"the pointer is back after the helper was killed", hidden && visibleNow(), @"hidden %d, back %d after %d ms", hidden, visibleNow(), waited);
    }
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    NSCursor *now = [NSCursor currentSystemCursor];
#pragma clang diagnostic pop
    printf("      the system tells its pointer: %s, seed %s, looks like \"%s\"\n", now ? "yes" : "no", CGSCurrentCursorSeed ? "yes" : "no", kindOf(now).UTF8String);
    for (NSArray *k in @[ @[ @"normal", @"arrowCursor" ], @[ @"ibeam", @"IBeamCursor" ], @[ @"hand", @"pointingHandCursor" ], @[ @"cross", @"crosshairCursor" ], @[ @"resize", @"resizeUpDownCursor" ] ])
        CHECK(@"recognizes", [kindOf(byName(k[1])) isEqualToString:k[0]], @"%@ as %@", k[1], kindOf(byName(k[1])));
    gSpeaker = speaker();
    double level = -1;
    BOOL muted = NO;
    BOOL has = readVolume(&level, &muted);
    printf("      volume: %s %.2f%s\n", has ? "readable" : "not readable (no speaker?)", level, muted ? ", muted" : "");
    CGWarpMouseCursorPosition(was);
    deskSelfTest();
    printf("%d failed\n", bad);
    return bad ? 1 : 0;
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        setvbuf(stdout, NULL, _IOFBF, 1 << 16);
        BOOL desk = NO, test = NO;
        for (int i = 1; i < argc; i++) {
            if (!strcmp(argv[i], "--desk")) desk = YES;
            else if (!strcmp(argv[i], "--selftest")) test = YES;
            else if (atoi(argv[i]) > 1) gParent = (pid_t)atoi(argv[i]);
        }
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory]; // no icon in the Dock
        if (test) return selfTest();
        if (desk) return deskMain();

        leaveWithParent(^{ showArrow(YES); });
        readCommands(^(NSString *line) {
            if ([line isEqualToString:@"CURSOR_HIDE"]) gWantHidden = YES;
            else if ([line isEqualToString:@"CURSOR_RESTORE"]) gWantHidden = NO;
            else if ([line isEqualToString:@"CURSOR_FORCE_RESTORE"]) {
                gWantHidden = NO;
                showArrow(YES);
            }
            settleArrow();
        });
        watchMouse();
        watchVolume();
        sayLine(@"READY");
        look();
        [NSApp run];
        showArrow(YES);
    }
    return 0;
}
