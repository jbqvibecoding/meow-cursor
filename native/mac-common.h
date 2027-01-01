// What both parts of the macOS helper share. mac-hook.m: the mouse. mac-desk.m (--desk): Dock, windows, sound.
#import <Cocoa/Cocoa.h>

extern pid_t gParent;                    // the app that started us; its windows and its sound are not "somebody else's"
void sayLine(NSString *line);            // one line to the app, from any thread
void leaveWithParent(void (^tidy)(void)); // calls tidy and ends when the app ends, says QUIT or a signal comes
void readCommands(void (^take)(NSString *line)); // every line from the app, on the main queue

int deskMain(void);
void deskSelfTest(void);
