# Semantic Canvas

Semantic Canvas finds the semantic route between two works of art from [Design Museum Gent](https://www.designmuseumgent.be) (DMG) and turns it into an interactive p5.js artwork. Routes come from DMG's Linked Open Data, or pass through Wikidata, both queried with SPARQL. A saved artwork gets its own page and can be shared in several decentralised ways: the Solid Pod of the person who made it, the Fediverse (ActivityPub), an RSS feed and Webmention.

**Live:** https://webtopics.jessejadonlatre.ikdoeict.be  
**Source:** https://github.com/Jessejadon/semantic-canvas (public mirror of the GitLab repository that deploys)  
Web Topics course project. The goals come from the project proposal (`WT_Projectvoorstel_final.pdf`).

## Trying it

1. On the home page, search for two works (for example *Coupe Monnaie du Pape* and *Zetel uit Villa Hohenhof*) and pick a data source: **Design Museum Gent** or **Wikidata**.
2. The route appears as a canvas, with the route itself listed beside it. Drag the nodes, press **Semantic Overlay** to pause the simulation and show labels, and open **Toon JSON-LD** for the raw data.
3. **Opslaan als kunstwerk** saves it and opens its page, `/art/<id>`. That page is where you share it: **Bewaar in mijn Pod**, **Deel op de Fediverse**, and the Webmention form under **Genoemd op**.
4. Log in with a Solid Pod (**Inloggen met Solid**, top right) to save artworks in your Pod and see them in **Mijn Galerij** (`/galerij`).

## Where each topic lives

| Topic | What it does | Where to see it | Code |
|---|---|---|---|
| Linked Data & SPARQL | Shortest route (up to 6 hops) between two DMG works via makers, materials, techniques, object types and places. DMG: bidirectional search, one small SPARQL query per step on `stad.gent/sparql`. Wikidata: through the works' mapped makers and Getty concepts, with a 5-second timeout warning. Source toggle and JSON-LD debug panel. | Home page | `server/utils/sparql/`, `server/api/path.post.ts` |
| Generative art (p5.js) | Responsive canvas. Edge thickness follows the predicate weight (rarer link = heavier), colour follows the relationship type, and the hop count sets gravity and distance in a hand-written force simulation. Drag-and-drop and the Semantic Overlay. | Home page, `/art/<id>` | `app/components/organisms/SemanticCanvas.client.vue`, `app/utils/canvas/`, `app/utils/forceSimulation.ts`, `app/utils/routeArt.ts` |
| ActivityPub | Bot `@bot@<domain>` with WebFinger and an actor. Sharing sends a signed `Create` (HTTP Signatures, `node:crypto`) whose Note carries the route as a JSON-LD string. It goes to a test account's inbox and to followers, and the page shows a permalink after the 202. Follow and Undo are handled in the inbox. | **Deel op de Fediverse** on `/art/<id>`; search `@bot@webtopics.jessejadonlatre.ikdoeict.be` on Mastodon | `server/utils/activitypub/`, `server/routes/.well-known/`, `server/routes/users/bot/` |
| Webmention | Each artwork page advertises `/webmention` (`<link>` and a `Link` header). Incoming mentions are stored, then verified asynchronously by fetching the source. Verified ones appear under **Genoemd op**. Visitors can also send one through the form. Every new artwork also sends a Webmention to the author's blog, [webmention.jessejadonlatre.ikdoeict.be](https://webmention.jessejadonlatre.ikdoeict.be/), which receives it through webmention.io and lists it. The artwork page is an `h-entry` (microformats), so receivers show its title, image and author. | `/art/<id>`, the blog page | `server/utils/webmention/`, `server/routes/webmention.post.ts` |
| RSS | `/feed.xml`, hand-written RSS 2.0: the 50 newest artworks with a unique GUID, the two works as title, a link to the canvas, and the route steps with their SPARQL property paths. Validates with the W3C Feed Validator. | `/feed.xml` | `server/utils/rss.ts`, `server/routes/feed.xml.get.ts` |
| Solid | WebID login (Inrupt), name in the navigation bar. **Bewaar in mijn Pod** writes the artwork's JSON-LD (with the route) and its PNG to a public folder, `semantic-canvas/`. **Mijn Galerij** reads them back. Saved search pairs go to a private folder in the Pod. | Log in, then `/art/<id>` and `/galerij` | `app/utils/solidPod.ts`, `app/composables/useSolid.ts` |
| Nostr (nice to have) | Not implemented. | | |

More detail:
- `docs/sparql-research.md`: the SPARQL research, including measurements and why a single property-path query doesn't work on these endpoints.
- `docs/deploy.md`: deployment.

## Running it locally

Requirements: Node.js 26 (see `.nvmrc`) and pnpm 12. The project only uses pnpm.

```bash
pnpm install
cp .env.example .env   # optional for the basics, see below
pnpm dev               # http://localhost:3000
```

Searching, the canvas, saving and RSS work without any configuration. Data is written to `.data/`: a SQLite database, the artwork PNGs and a route cache. Delete `.data/cache` to force fresh SPARQL queries.

Other commands:

| Command | Purpose |
|---|---|
| `pnpm build`, `pnpm preview` | Production build (`.output/`) and running it |
| `pnpm lint`, `pnpm lint:fix`, `pnpm typecheck` | ESLint (with stylistic rules) and vue-tsc |
| `pnpm ap:keygen [file.pem]` | Creates the ActivityPub bot's RSA key, printed for `.env` or written to a file |
| `pnpm data:wikidata-map` | Rebuilds `server/data/getty-wikidata.json`, the Getty AAT/TGN to Wikidata mapping |

## Configuration

Every setting is an environment variable that overrides `runtimeConfig` in `nuxt.config.ts`. `.env.example` lists them all. The ones that matter:

| Variable | Needed for |
|---|---|
| `NUXT_PUBLIC_SITE_URL` | The public `https://` address. Used in links, JSON-LD IDs, RSS, ActivityPub and Webmention. |
| `NUXT_ACTIVITYPUB_PRIVATE_KEY` or `NUXT_ACTIVITYPUB_PRIVATE_KEY_FILE` | The bot's key, from `pnpm ap:keygen`. Use the file variant on hosts that limit variables to 255 characters. Keep it secret. Changing it breaks existing followers. |
| `NUXT_ACTIVITYPUB_TARGET_ACCOUNT` | The Mastodon account every shared artwork is delivered to, for example `@you@mastodon.social`. It isn't tagged; follow the bot from it to see the posts in its timeline. |
| `NUXT_WEBMENTION_PING_TARGET` | Optional. A page (for example your blog) that every new artwork sends a Webmention to. Its endpoint must accept mentions for that page's domain. Live: `https://webmention.jessejadonlatre.ikdoeict.be/`. |
| `NUXT_SPARQL_USER_AGENT` | Wikimedia asks for a User-Agent with contact details. |

ActivityPub and outgoing Webmentions only work from a public HTTPS address, so other servers can fetch the actor and the pages.

## Deployment

GitLab CI (`.gitlab-ci.yml`) runs lint, typecheck and build on every push. A push to `main` deploys to Plesk over SSH. The new build is uploaded next to the old one and swapped in, then the job waits until the live site serves it. `docs/deploy.md` covers the one-time setup and rolling back.

## Known limitations

- **DMG endpoint:** `stad.gent/sparql` sometimes cuts off responses. Queries are kept small and retried, but a search can occasionally fail.
- **Wikidata coverage:** works without a maker or concept mapped to Wikidata get a "geen Wikidata-koppeling" message instead of a route.
- **Saved artworks can't be changed or deleted:** copies of them live in RSS, on the Fediverse and in Pods. **Maak een variant** starts a new artwork from an existing one.

## License

The code is released under the [MIT License](LICENSE).

That covers the code only. The museum photos shown on the canvas and in the saved PNGs come from Design Museum Gent and Wikimedia Commons and keep their own licenses (CC0, but some CC BY-NC-ND or in copyright); each artwork page lists them under **Fotocredits**. The DMG and Wikidata data keep the terms of their publishers.
