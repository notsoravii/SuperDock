# Technical debt

Known limits, most important first. `shortcut:` comments mark smaller ones in the code.

| Limit | Why | What would fix it |
|---|---|---|
| The page host uses several helper processes, so memory is above the 100 MB goal | It is how the web view in Windows works | Draw the interface natively. That would mean writing it again |
| Glass uses a picture of the desktop that is taken again every few seconds | Windows' own blur cannot be cut to the shape of the island or bent at its edge | Live capture on the graphics chip, at the cost of more power |
| A forgotten PIN means the passwords are lost, and so does a new Windows without a saved copy | The PIN makes the key, and the list is encrypted for one Windows account | Nothing for the PIN, on purpose. Remind the person to save a copy |
| The password manager does not fill in forms in browsers | That needs an extension for each browser | Write one that talks to SuperDock on this PC |
| Keyboard lights cannot be changed | Windows has no general way, each maker has its own | Support for single makers |
| Transcription reads WAV and uses the speech engine in Windows | A better model is a large download | Let the person choose a local model file |
| Background removal needs Windows 11, about 800 MB of free memory for a moment and 4 to 6 seconds. It keeps the main subject, so it cannot be told which of several things to keep | The model is one fixed file of 44 MB | Let the person mark what to keep |
| Search inside files finds words from their start, so `User` does not find `getUser` | The word list stays about a third as large this way | Index parts of words |
| The text of pictures and scanned PDFs is not in the file index | Reading them all would keep the processor busy for hours | Read them on request |
| Equaliser works on the Play queue only | Changing other apps' sound needs a signed audio driver | A driver |
| Notifications cannot be answered from the island | Windows gives this only to the app that sent them | Not possible today |
| Virtual desktops can be listed and named through settings Windows keeps, and switched with its own shortcuts | There is no public API | Change when Windows offers one |
| Packages are not sandboxed | Needs a separate restricted process and broker | Run packages in an AppContainer |
| Interface scripts share one scope | Kept from the prototype | Split into modules when the next large part is added |
| Interface text is only in English | Not in the first version | Move the text into one table |
