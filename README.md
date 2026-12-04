# Bolt Launcher

Electron + React + TypeScript + Tailwind.

## Run it

    npm install
    npm run dev

## Where things live

- `src/main/index.ts`: the window and app lifecycle (Node side)
- `src/preload/index.ts`: the safe bridge between Node and the UI
- `src/renderer/src/`: everything you see (React)
  - `data/profiles.ts`: the Bolt Client profile, supported versions, and selectable mods
  - `components/`: title bar, sidebar, play bar, profile editor
  - `pages/`: Play, Profiles, Cosmetics, Settings

Launcher name and tagline are set in `src/renderer/src/data/app.ts`. Bolt Client versions are set in `data/profiles.ts`.

## Microsoft login setup

Minecraft sign-in needs an Azure app registration, and Mojang has to approve it.

1. Go to https://portal.azure.com, open **App registrations**, and choose **New registration**.
2. Name it after your launcher. The name cannot contain Mojang, Minecraft, Microsoft, Live, Xbox, Discord, or Hypixel.
3. Under **Supported account types**, choose **Personal Microsoft accounts only**.
4. Register, then open **Authentication**. Add a platform, **Mobile and desktop applications**, and tick the `nativeclient` redirect URI. Then turn on **Allow public client flows** and save.
5. On the **Overview** page, copy the **Application (client) ID** and the **Directory (tenant) ID**.
6. Paste the client ID into `src/main/auth/config.ts`.
7. Ask Mojang to approve it at https://aka.ms/mce-reviewappid (you will need both IDs).

Until Mojang approves the ID, sign-in works up to the last step and then shows a message
that Minecraft rejected the app ID. That is expected.

## Installing and launching the game

Pressing Play downloads what is missing, then starts the game:

1. Minecraft itself (version file, game jar, libraries, assets)
2. The exact Java version that Minecraft version needs, from Mojang
3. The game, started with your memory setting

Everything is stored in the launcher's data folder (`minecraft/`, `runtime/`, `instances/`).
The first launch of a version is slow because of the downloads. After that it starts quickly.
If the game closes right after starting, the error shows the path to `bolt-launch.log`.

Then it sets up Fabric and installs the profile's mods from Modrinth into the profile's `mods` folder:

- The newest release for the profile's Minecraft version is chosen, and required dependencies are added automatically.
- Every download is checked against the hash Modrinth publishes, and rejected if it doesn't match.
- Fabric API is installed for Fabric profiles, and Mod Menu is installed for custom profiles.
- Bolt Client's built-in mod is bundled for Minecraft 1.20.1, 1.21, 1.21.1, 1.21.2, 1.21.3, 1.21.4, 1.21.5, 1.21.6, 1.21.7, 1.21.8, 1.21.9, 1.21.10, 1.21.11, 26.1, 26.2, and 26.3. The matching JAR is installed for the selected version. Sodium remains selectable in the Bolt Client profile.
- Bolt Client settings are shared between the version-specific instances, so changes carry over when switching Minecraft versions.
- Mods with no version for that Minecraft version are skipped, and the launcher tells you which.
- Only files the launcher installed itself are ever removed. Mods you add by hand stay.

### Offline test account (development only)

Running `npm run dev` adds a **Developer** section to Settings. Turn on the offline test
account and Play works without signing in. It only works in singleplayer and local worlds,
and the option does not exist in released builds.

### About the pinned versions

`@xmcl/core` and `@xmcl/installer` are pinned to exact versions on purpose. Newer releases
of one of their dependencies were published with a broken package reference, which makes
`npm install` fail. Do not upgrade them without testing `npm install` first.

## Custom profiles and mod search

Profiles you make are saved to `profiles.json` in the launcher's data folder.
In a profile's editor, the **Add mods** box searches Modrinth for Fabric mods that work with
the profile's Minecraft version and can run on the client. With nothing typed it lists the most
downloaded mods. Mods are stored by their Modrinth ID, and their required dependencies are
added automatically when you press Play.
# Building the Windows alpha installer

On a Windows x64 development machine, install dependencies with `npm install`, then run:

```powershell
npm run package:win
```

The command builds the app and creates a per-user NSIS installer under `release/`, named like `Bolt-Launcher-Setup-0.1.3-x64.exe`. The installer adds Start Menu and desktop shortcuts and can be installed over an earlier alpha build. Windows may show an unknown-publisher warning until the launcher is code-signed. Released builds check the GitHub Releases page for updates when they start.

