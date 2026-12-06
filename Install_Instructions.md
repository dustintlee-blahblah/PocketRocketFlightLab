# How to Install Pocket Rocket Flight Lab

Pocket Rocket Flight Lab is a free rocket flight simulator by Dustin Lee. It runs on your phone or computer, and
once it's installed it can change a design's configuration, build rockets from scratch, run full simulations and make
flight reports with no internet. There are three versions. Pick the one that matches your device below, then follow
just that section.

| Your device                                | Use this version                                               |
| ------------------------------------------ | -------------------------------------------------------------- |
| Android phone or tablet                    | [The Android app (.apk file)](#android-phone-or-tablet)        |
| iPhone or iPad                             | [The iPhone web app](#iphone-or-ipad)                          |
| Windows, Mac, Linux or Chromebook computer | [The HTML version (one web page file)](#computer-html-version) |

Everything comes from one place, the project's download page on GitHub:
<https://github.com/dustintlee-blahblah/PocketRocketFlightLab/releases/latest>

The app is free, open source (GPLv3) and has no ads or accounts.

## Android phone or tablet

This app isn't in the Google Play Store, so you install it straight from the download page. Android calls this
"sideloading." It's safe to do, but your phone will ask you to confirm a couple of times. That's normal.

1. **Open the download page on your phone in Chrome:**
   <https://github.com/dustintlee-blahblah/PocketRocketFlightLab/releases/latest>
2. **Scroll down to "Assets" and tap the file that ends in .apk.** If you don't see the files, tap the word
   "Assets" to open the list.
3. **If Chrome warns that the file might be harmful, tap Download anyway.** Chrome says this about every app that
   doesn't come from the Play Store.
4. **Open the file when it finishes.** Tap Open in the pop-up at the bottom of the screen, or pull down your
   notifications and tap the download. You can also find it in the Files app under Downloads.
5. **Allow installing.** The first time, Android says something like "For your security, your phone is not allowed
   to install unknown apps from this source." Tap Settings, turn on **Allow from this source**, then tap the back
   arrow.

   > **Samsung phones (and some other versions of Android)** may have an extra layer of security called Auto
   > Blocker. If you get an "unknown app blocked" message, turn it off for now in Settings > Security and Privacy >
   > Auto Blocker, and turn it back on after installing.

6. **Tap Install.**
7. **If Google Play Protect pops up,** tap More details (or the small arrow), then **Install anyway**. If it offers
   to scan the app, you can let it.
8. **Tap Open.** The app's icon is now on your home screen or in your app list like any other app.

Optional: once it's installed, you can go back to Settings and turn **Allow from this source** off again for Chrome.

**Updating later:** in the app, open Settings and tap **Check for updates**. If there's a newer version, it
downloads the new .apk. Open it and tap Update. Your saved designs and flights stay put.

## iPhone or iPad

On iPhone you don't download the app from the App Store. Instead, you add it to your home screen from Safari. After
that it opens like a normal app and works with no internet. You need iOS 16.4 or newer (Settings > General > About >
iOS Version).

1. **Open Safari** (the blue compass app) and go to: <https://dustintlee-blahblah.github.io/PocketRocketFlightLab/>
2. **Wait for the app to finish loading on the page.**
3. **Tap the Share button.** It's a square with an arrow pointing up, at the bottom of the screen (on an iPad, at the
   top right). On newer iPhones you may need to tap the **•••** button first, then Share.
4. **Scroll down and tap "Add to Home Screen."** If you don't see it, scroll to the bottom of the list and tap Edit
   Actions to add it.
5. **Tap Add** (top right). If you see an **Open as Web App** switch, leave it on.
6. **Open the app once from your home screen while you still have internet.** This saves everything it needs onto
   your phone. From then on it works anywhere, even in airplane mode at the launch field.

Tips for iPhone:

- **Always open it from the home screen icon,** not from the Safari tab. The Safari tab is just the installer.
- **Saving files:** when you save a design or export a report, the iPhone share sheet appears. Tap **Save to Files**
  to keep it, or send it in a message or email.
- **Deleting the home screen icon deletes the app's saved data.** Save your designs to Files first if you want to
  keep them.
- **Something not working?** The [README's iPhone section](README.md#installing-on-an-iphone-or-ipad) has a short
  troubleshooting list.

**Updating later:** in the app, open Settings and tap **Check for updates**. It fetches the new version and restarts
by itself.

## Computer (HTML version)

The HTML version is a single, self-contained web page file. There's nothing to install: you download it and open it
in your web browser. It also works on phones, but the Android app and iPhone web app are much better suited to phone
use.

1. **Open the download page on your computer:**
   <https://github.com/dustintlee-blahblah/PocketRocketFlightLab/releases/latest>
2. **Under "Assets," click the file that ends in .html.** It saves to your Downloads folder.
3. **Move it somewhere you'll find it,** such as a folder called "Pocket Rocket" in Documents or on your desktop.
4. **Double-click the file.** It opens in your web browser (Chrome, Edge, Firefox and Safari all work). That's it:
   you're running the app.
5. **Optional:** bookmark the page in your browser, or make a desktop shortcut to the file, so it's one click next
   time.

**3D CAD export (Export CAD):** the web version needs one extra file for this, `step-kernel.js`, saved in the same
folder as the .html file. It's listed under Assets; download it into that folder too. Everything else works without
it.

**Updating later:** in the app, open Settings and tap **Check for updates**. It opens the download page. Download
the new .html file and use it in place of the old one. Design files you've saved aren't affected.
