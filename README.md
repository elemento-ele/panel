<p align="center">
  <img alt="Hostimet Panel dashboard" src=".github/assets/hostimet/01-dashboard.webp" width="100%">
</p>

<h1 align="center">Hostimet Panel</h1>

<p align="center">
  <strong>Game and cloud hosting panel — Pterodactyl v2, rebuilt the Hostimet way.</strong><br>
  Dark navy/black theme, flat orange accent, real Minecraft features. No fake buttons.
</p>

---

## What is this?

Hostimet Panel is our fork of [Pterodactyl Panel v2](https://github.com/pterodactyl/panel)
(`2.0-develop`) with a full Hostimet theme and real Minecraft server features
built on top. Every page is redesigned, and every feature below is wired to a
real backend — if something is not ready, it is honestly marked disabled
instead of pretending to work.

## Screenshots

| Console | Files |
| --- | --- |
| ![Console](.github/assets/hostimet/03-console.webp) | ![Files](.github/assets/hostimet/06-files.webp) |

| Plugins | Dashboard |
| --- | --- |
| ![Plugins](.github/assets/hostimet/14-plugins.webp) | ![Dashboard](.github/assets/hostimet/01-dashboard.webp) |

## Theme / UI

- Hostimet dark navy/black theme with flat orange accent
- Login page — no Discord button, no fake server-status card, no demo banner
- Dashboard — Welcome back card, search, server cards with Online/Offline,
  IP, CPU, RAM, Disk and Manage button
- Sidebar with power buttons and grouped server menu
- Redesigned pages: Account, Admin, Console, Files, Databases, Backups,
  Network, Schedules, Users, Startup, Settings, Activity
- Proper SVG icons, thin borders, small radius — no glow, no gradients,
  no oval/pill controls

## Minecraft features

- **Versions** — install/switch Paper, Folia, Velocity, Waterfall, Purpur,
  Vanilla, Pufferfish, BungeeCord, Mohist and Arclight from official sources,
  with backup before jar replace, Java-version check and checksum check
- **Plugins** — Modrinth search + real install
- **Mods** — Modrinth search + real install
- **Modpacks** — Modrinth `.mrpack` install
- **Worlds** — zip upload or HTTPS zip URL, `level.dat` check, old world preserved
- **Properties** — real `server.properties` editing
- **Variables** — real startup variables from the API
- **Subdomains** — backend built, gated until Cloudflare is configured in Admin
- In-page confirm dialogs and progress/success/error toasts

## Console + Files

- Monaco editor, lazy-loaded only when a file is opened (CodeMirror fallback)
- Jar/binary file click shows file info + Download, no error page
- Console with status header, Ctrl+F search, copy, clear, follow,
  command history and completion

## Also merged

Update checker, auto stop/start during installs, crash auto-restart with
crash report, player list with kick/ban/op, world rollback, modpack loader
auto-install, datapacks, resource packs, Spigot via BuildTools, Java version
switcher, egg changer, server icon changer, MOTD editor, whitelist/ops/bans
manager, LuckPerms helper, admin node health with bulk power actions, and
mobile layout + PWA.

## Base

Built on Pterodactyl v2: PHP/Laravel backend, React frontend, Wings daemon,
game servers in isolated Docker containers.

- [Panel Documentation](https://docs.pterodactyl.io/v2/panel/getting-started)
- [Wings Documentation](https://docs.pterodactyl.io/v2/wings/installing)

## License

Pterodactyl® Copyright © 2015 - 2022 Dane Everitt and contributors.

Code released under the [MIT License](./LICENSE.md).
