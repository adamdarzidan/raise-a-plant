#pragma once

// The talk-to-your-plant flow, run in its own task:
//   finished recording -> server does whisper + Claude + text-to-speech
//   -> pot plays the reply. If the plant asked something back, the mic
//   reopens by itself so the conversation can continue.
// It also plays lines the server sends when plants chat with each other.
//
// Wi-Fi mode: recordings go to the server over HTTP, chat lines arrive as
// MQTT commands. Cable mode: everything goes over USB through the bridge
// (firmware/scripts/serial_log.py --bridge).
void voiceSetup();

// True from the end of a recording until the reply has finished playing.
// Don't start a new recording while this is true (it'd hear itself).
bool voiceIsBusy();

// True while a reply or chat line is coming out of the speaker.
bool voiceIsSpeaking();

// Stop talking right now (the button was pressed: a human wants to talk).
void voiceInterrupt();

// Wi-Fi mode, from MQTT commands: play a line (plant chat, or the plant
// commenting on its sensors) (path on the server, e.g.
// "/audio/x.mp3"), or stop playing one (a human started talking elsewhere).
// listen: reopen the mic afterwards (the plant asked you something).
void voicePlayRemote(const char *path, const char *emotion, const char *id, bool listen = false);
void voiceStopRemote();
