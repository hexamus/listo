Version française : [README.fr.md](README.fr.md)

# Listo

**Listo is an app for shared lists (shopping, tasks, gift ideas), designed for the phone, that you install on your own server.** Free, ad-free, in French and English, for a family or a small group of close friends.

## The essentials

- **Lists shared live**: shopping (by aisle or by store, live barcode scanning with the camera), tasks (due date, reminders, repeat, assignment) and wishes (reservations the person being spoiled never sees). An item checked on one phone is checked on the others within seconds. A list you no longer need can be archived (read-only, out of the way) instead of deleted.
- **Agenda**: your appointments (also over several days) and everything with a date, as a list or a calendar.
- **Notes**: text that saves itself, with simple formatting and labels.
- **Projects**: boards of cards in columns, to run a renovation or plan a party together.
- **Home**: tiles that show what matters at a glance, chosen by each person, with one Home for the phone and another for the computer; a tile can show a list (to tick without opening it) or a note.
- **Sharing** with Listo people (“Can edit” or “Read only”) or through a temporary link; Admin, User and Guest accounts.
- **Notifications** in the app and, if you want, on the phone or the computer.
- **Phone and computer**: on a computer, a two-area layout and keyboard shortcuts; it also works without a network, and everything is sent when it comes back.
- **AI assistants** (for example Claude): they read and, if you allow it, write to your lists, notes, projects and agenda, and can add photos (an assistant that can send a file sends them as they are).

Notes, Agenda, Projects and voice dictation are enabled or disabled for yourself in Settings › Features. Everyone can download everything they see in one .zip file (readable lists and notes, projects, agenda as .ics, photos if wanted): My account › Export my data. Appointments also go into your phone's calendar: “Add to my calendar”, or “Export agenda” at the bottom of the Agenda; and the other way round, “Import an .ics file” brings in another calendar's appointments, without duplicates. After each update, “Changelog” (Settings › About) says what it brought. All the details are in **a single guide**, the same in the app (Settings › Help), online at **<https://magicgg91.github.io/listo/>** (in French: <https://magicgg91.github.io/listo/fr/>) and in the repository: [docs/guide.en.md](docs/guide.en.md).

## Screenshots
| ![“Home”: greeting and date, sync badge, bell with 4 unread, tiles “Agenda” (overdue, today, later), “Lists” by type, “To give” (the gifts I reserved, one I chip in for), “Notes” (latest notes, “New note”) and “Account”](docs/images/en/accueil.png) | ![“Lists”: type filter, the automatic “To give” card first (3 of 4 gifts still to buy), then the lists with their icon, count of remaining items and people, menu bar with five buttons](docs/images/en/listes.png) | ![Shopping list sorted by aisle, with quantities; an item Emma just added is highlighted](docs/images/en/liste-courses.png) | ![Checked items, struck through, grouped at the bottom in “In the cart”](docs/images/en/liste-courses-cochee.png) | ![Scan mode: the product found from its barcode, with its brand and size](docs/images/en/mode-scan.png) |
| :---: | :---: | :---: | :---: | :---: |
| Home | Lists | Shopping by aisle | “In the cart” | Scan mode |
| ![Task list: priority, due date and time, overdue tasks, a repeating task assigned to me, a done task](docs/images/en/liste-taches.png) | ![“Agenda”, “List” view: the tasks to do from every list, overdue, today, tomorrow, this week](docs/images/en/echeances.png) | ![Wish list seen by the person giving: price, priority, reservations (one by me, one I chip in for with others), chipping in open to others](docs/images/en/liste-envies.png) | ![“To give” page: my gifts grouped by person (Emma, Grandma, Lily), with price and list; the one already bought is checked and struck through](docs/images/en/a-offrir.png) | ![“Notes”: a pinned note, then the others, with the people they are shared with and the dot for what is new](docs/images/en/notes.png) |
| Tasks | “Agenda” | Wishes, reservations | “To give” | Notes |
| ![A note shared by Emma, open: “Saved” at the top, the people, text with a clickable link, “Edited by Emma · 5 min ago”](docs/images/en/note-partagee.png) | ![“Notifications” page: 4 unread today (a note changed, items added, a reminder, the morning summary), then yesterday](docs/images/en/notifications.png) | ![Public page of a list, read only, opened without an account](docs/images/en/page-publique.png) | ![“AI assistants” screen: address to enter and an authorized connection](docs/images/en/assistants-ia.png) | ![Settings screen: account, notifications, list trash, notes trash, administration, help](docs/images/en/reglages.png) |
| Shared note | Notifications | Public link | “AI assistants” | Settings |

*Demo instance, account in English. The first names, lists, notes and projects are made up, here as in the help, the guide and the design mockups.*

## Installation in three commands

You need a Linux server with Docker, a domain name, and an HTTPS reverse proxy, any one will do (Nginx Proxy Manager, Caddy, Traefik, nginx, Apache…).

```sh
mkdir -p /opt/listo && cd /opt/listo     # then copy docker-compose.yml there and adjust it
docker compose up -d                     # downloads and starts Listo
# then open Listo's address right away and create the Admin account (no code)
```

The full step-by-step (settings, what the proxy must do with an example for Nginx Proxy Manager, secret key, checks) is in the guide, [Installation chapter](docs/guide.en.md#installation). Backups: [guide](docs/guide.en.md#sauvegardes) (keep the whole `secrets/` folder with the database, and a copy off the machine). Restore, updates and server troubleshooting: the operations guide, [docs/exploitation.md](docs/exploitation.md) (in French). The container logs are capped by `docker-compose.yml` at 3 files of 10 MB.

## Limits

**No data sent anywhere other than your server**, except for four exceptions that can be disabled: the check for a new version (GitHub), the name of a scanned product (Open Food Facts), **push notifications** (off by default, `LISTO_PUSH=on`) and **voice dictation** (chosen by each person; the voice goes to the browser's speech recognition service). An AI assistant you connect (`LISTO_MCP=on`) receives what you allowed it. Details: [guide](docs/guide.en.md#limites). In French and English, no payment; notifications on iPhone and iPad: iOS 16.4 or later, with Listo installed on the home screen ([Notifications chapter](docs/guide.en.md#notifications)).

## Useful links

- [The online guide](https://magicgg91.github.io/listo/) ([in French](https://magicgg91.github.io/listo/fr/)), or [docs/guide.en.md](docs/guide.en.md) in the repository (in French: [docs/guide.md](docs/guide.md)): for everyone.
- [docs/cahier-des-charges.md](docs/cahier-des-charges.md) (in French): features, rights, data model, security, decisions; [docs/developpement.md](docs/developpement.md) (in French): code organization, tests, checks on phones; [docs/mcp-cadrage.md](docs/mcp-cadrage.md) (in French): the design of access for AI assistants (MCP); [design/README.md](design/README.md): the design kit.

## Security

Two-factor authentication (required for Admins), optional sign-in through your own identity provider (Authelia, Authentik, Pocket ID…), nightly backup. Listo's port is only published on the local network; only the HTTPS proxy must be able to reach it. Strongly hashed passwords (too common ones refused), protected cookies, sessions of 90 days at most, lockout after 5 attempts, password asked again before sensitive Admin actions, strict content security policy. To report a vulnerability, privately: [SECURITY.md](SECURITY.md).

## Licence and credits

**Apache-2.0** licence, © magicgg91: [LICENSE](LICENSE). If you reuse it, keep [NOTICE](NOTICE) and the author credit. Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Barcode reader: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT and Apache-2.0). Common-password list: [SecLists](https://github.com/danielmiessler/SecLists) (MIT) and [Richelieu](https://github.com/tarraschk/richelieu) (CC BY 4.0). Product names: [Open Food Facts](https://world.openfoodfacts.org) (ODbL). Developed with the help of Claude (Anthropic).
