// Parcours d'un agent qui supprime et dépose un logo par le serveur MCP du CRM, sur l'app lancée et le bucket R2 admin de dev :
// lead en conservation refusé avec son jour de fin, lead échu listé par `retentionOver` puis supprimé avec sa cascade,
// entreprise liée refusée avec ses causes, logo déposé par `crm_upload` puis la commande `curl` rendue, remplacé (l'ancien fichier part),
// image trop petite refusée en 422, entreprise supprimée avec son logo.
// Les leads sont créés par les outils, puis l'un est vieilli par SQL : aucune fiche existante n'est touchée.

import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import sharp from "sharp"

import {
  apiKeyScreens, BASE, callTool, closeAdmin, connectMcp, one, openAdmin, play, refusalDetail, refusalOf, runPrefix, sampleErrors, sql,
} from "./_common.mjs"

// PNG uni de `size` px de côté : deux couleurs donnent deux contenus, donc deux noms de fichier (`logo-<hash>.png`)
const solidPng = (size, background) => sharp({ create: { width: size, height: size, channels: 3, background } }).png().toBuffer()

const FIRST_LOGO = await solidPng(64, { r: 200, g: 40, b: 40 })
const SECOND_LOGO = await solidPng(48, { r: 40, g: 40, b: 200 })
const TOO_SMALL_LOGO = await solidPng(16, { r: 40, g: 200, b: 40 })

const session = await openAdmin()
const { errors } = session
const { createKey, deleteKey } = apiKeyScreens(session.page)

const prefix = runPrefix()
const names = {
  key: `${prefix} purge`,
  companySlug: `${prefix}-acme`,
  companyName: `${prefix} Acme`,
  fresh: `${prefix} Jane Doe`,
  expired: `${prefix} John Roe`,
  action: `${prefix} relance`,
}
const state = { key: "", client: null, companyId: "", freshId: "", expiredId: "", firstLogo: "", secondLogo: "" }
const tempDir = mkdtempSync(join(tmpdir(), "crm-verify-depot-"))

const call = (name, args) => callTool(state.client, name, args)
const deleteArgs = (entity, id, label) => ({ entity, id, label })
const count = (statement) => one(statement)
const personCount = (id) => count(`select count(*) from freelance."Person" where id = '${id}'`)
const logoColumn = () => one(`select coalesce("logoFilename", '') from freelance."Company" where id = '${state.companyId}'`)

// Lecture d'un fichier du bucket admin par la route gardée, avec la session ouverte du scénario
async function readAdminAsset(key) {
  const response = await session.context.request.get(`${BASE}/admin/api/assets/${key}`)
  return { status: response.status(), type: response.headers()["content-type"], bytes: await response.body() }
}

// Dépôt comme l'agent le fait : un ticket par `crm_upload`, puis `curl --upload-file` sur l'adresse rendue (jamais affichée)
async function deposit(bytes, overrides = {}) {
  const file = join(tempDir, "logo.bin")
  writeFileSync(file, bytes)
  const ticket = await call("crm_upload", {
    entity: "company", id: state.companyId, slot: "logo", contentType: "image/png", size: bytes.length, ...overrides,
  })
  const curl = () => {
    const run = spawnSync("curl", ["--silent", "--fail-with-body", "--upload-file", file, ticket.uploadUrl], { encoding: "utf8" })
    return { exit: run.status, body: run.stdout }
  }
  return { ticket, first: curl(), replay: curl }
}

const storedOf = ({ first }) => (first.exit === 0 ? JSON.parse(first.body) : { key: "", cascade: [] })

// Détail d'un contrôle de dépôt : la clé rendue, ou l'échec de curl avec ce que l'app a répondu
const uploadDetail = ({ first }, key) => (first.exit === 0 ? key : `dépôt échoué, curl code ${first.exit} : ${first.body.slice(0, 120)}`)

// Retire par SQL ce que le passage a laissé : les personnes (leurs rôles et actions partent en cascade), l'entreprise, la clé
function purge(report) {
  const likeName = `'${prefix} %'`
  const likeSlug = `'${prefix}-%'`
  // Une entreprise restée en base (échec en cours de route) part par SQL : son logo reste au bucket, à retirer par l'écran Assets
  const leftover = sql(`select coalesce(string_agg("logoFilename", ','), '') from freelance."Company" where slug like ${likeSlug} and "logoFilename" is not null`)
  if (leftover) report.note(`logo à retirer par l'écran Assets : ${leftover}`)
  sql(`
    DELETE FROM freelance."Person" WHERE name LIKE ${likeName};
    DELETE FROM freelance."Company" WHERE slug LIKE ${likeSlug};
    DELETE FROM auth.apikey WHERE name LIKE ${likeName};
  `)
  const left = sql(`
    SELECT (SELECT count(*) FROM freelance."Person" WHERE name LIKE ${likeName})
      || ' ' || (SELECT count(*) FROM freelance."ProspectingAction" WHERE title LIKE ${likeName})
      || ' ' || (SELECT count(*) FROM freelance."Company" WHERE slug LIKE ${likeSlug})
      || ' ' || (SELECT count(*) FROM auth.apikey WHERE name LIKE ${likeName});
  `)
  report.check(left === "0 0 0 0", "nettoyage : aucune personne, action, entreprise ni clé restant", left)
}

await play(
  "agents-crm-suppression-depot",
  [
    ["clé et client MCP", async (report) => {
      state.key = await createKey(names.key)
      state.client = await connectMcp("crm", state.key)
      const { tools } = await state.client.listTools()
      const toolNames = tools.map((tool) => tool.name)
      const entities = tools.find((tool) => tool.name === "crm_delete")?.inputSchema?.properties?.entity?.enum ?? []
      report.check(
        toolNames.includes("crm_delete") && toolNames.includes("crm_upload") && entities.length === 8 && !entities.includes("sourcing-candidate"),
        "le domaine crm liste crm_delete sur huit entités sans le candidat de sourcing, et crm_upload",
        `${toolNames.length} outils, ${entities.length} entités`,
      )
    }],
    ["entreprise et deux leads", async (report) => {
      const company = await call("crm_create", {
        entity: "company",
        data: { slug: names.companySlug, name: names.companyName, types: ["CLIENT_FINAL"] },
      })
      state.companyId = company.id
      const lead = (name, email) =>
        call("crm_create", { entity: "lead", data: { name, origin: "OUTBOUND", status: "PERDU", email, companyId: state.companyId } })
      state.freshId = (await lead(names.fresh, `${prefix}-a@example.com`)).id
      state.expiredId = (await lead(names.expired, `${prefix}-b@example.com`)).id

      // Le second lead date de 5 ans, sa dernière réponse de 4 ans : sa conservation de 3 ans a fini il y a un an
      sql(`
        UPDATE freelance."Person" SET "createdAt" = now() - interval '5 years' WHERE id = '${state.expiredId}';
        UPDATE freelance."Lead" SET "createdAt" = now() - interval '5 years' WHERE "personId" = '${state.expiredId}';
        INSERT INTO freelance."ProspectingAction" (id, title, channel, status, "occurredAt", "respondedAt", "personId", "updatedAt")
        VALUES (gen_random_uuid()::text, '${names.action}', 'DM_LINKEDIN', 'REPONDU', now() - interval '4 years', now() - interval '4 years', '${state.expiredId}', now());
      `)
      report.check(Boolean(state.companyId && state.freshId && state.expiredId), "crm_create crée l'entreprise et deux leads PERDU, l'un vieilli par SQL", company.slug)
    }],
    ["lead en conservation refusé", async (report) => {
      const endDay = one(`
        SELECT to_char((((l."createdAt" AT TIME ZONE 'UTC') + interval '3 years') AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD')
        FROM freelance."Lead" l WHERE l."personId" = '${state.freshId}'
      `)
      const refusal = await refusalOf(call("crm_delete", deleteArgs("lead", state.freshId, names.fresh)))
      report.check(
        refusal !== null && refusal.includes("PERDU") && refusal.includes(endDay) && personCount(state.freshId) === "1",
        "crm_delete refuse un lead PERDU en conservation, donne son jour de fin (3 ans après sa création) et rien n'est supprimé",
        refusalDetail(refusal, 160),
      )
    }],
    ["leads échus listés", async (report) => {
      const listed = await call("crm_query", { entity: "lead", filters: { retentionOver: true, companyId: state.companyId }, limit: 100 })
      const ids = listed.rows.map((row) => row.id)
      report.check(
        ids.length === 1 && ids[0] === state.expiredId,
        "crm_query avec retentionOver ne rend que le lead échu de l'entreprise du passage",
        `${listed.total} lead, ${ids.length} ligne`,
      )
      const all = await call("crm_query", { entity: "lead", filters: { companyId: state.companyId }, limit: 100 })
      report.check(all.total === 2, "🔍 sans le filtre, les deux leads de l'entreprise sont listés", `${all.total}`)
    }],
    ["entreprise liée refusée", async (report) => {
      const refusal = await refusalOf(call("crm_delete", deleteArgs("company", state.companyId, names.companyName)))
      report.check(
        refusal !== null && refusal.includes(names.fresh) && refusal.includes(names.expired) && refusal.includes("crm_update")
          && count(`select count(*) from freelance."Company" where id = '${state.companyId}'`) === "1",
        "crm_delete refuse l'entreprise tant que des personnes y sont rattachées, les liste et nomme crm_update",
        refusalDetail(refusal, 160),
      )
    }],
    ["purge du lead échu", async (report) => {
      const mismatch = await refusalOf(call("crm_delete", deleteArgs("lead", state.expiredId, `${names.expired} autre`)))
      report.check(
        mismatch !== null && mismatch.includes(names.expired) && personCount(state.expiredId) === "1",
        "🔍 crm_delete refuse un libellé différent du nom du lead et nomme le bon, le lead reste",
        refusalDetail(mismatch, 120),
      )
      const deleted = await call("crm_delete", deleteArgs("lead", state.expiredId, names.expired))
      const cascaded = (entity) => deleted.cascade.find((item) => item.entity === entity)?.ids ?? []
      report.check(
        deleted.deleted.id === state.expiredId && cascaded("person").includes(state.expiredId) && cascaded("prospecting-action").length === 1,
        "crm_delete supprime le lead échu malgré son statut PERDU et son action, la cascade nomme la personne et l'action",
        deleted.cascade.map((item) => `${item.entity}:${item.ids.length}`).join(","),
      )
      const left = count(`select (select count(*) from freelance."Person" where id = '${state.expiredId}') || ' ' || (select count(*) from freelance."ProspectingAction" where "personId" = '${state.expiredId}')`)
      report.check(left === "0 0", "la personne et son action ne sont plus en base", left)
    }],
    ["lead sans trace", async (report) => {
      await call("crm_update", { entity: "lead", id: state.freshId, fields: { status: "NOUVEAU" } })
      const deleted = await call("crm_delete", deleteArgs("lead", state.freshId, names.fresh))
      report.check(
        deleted.cascade.some((item) => item.entity === "person" && item.ids.includes(state.freshId)) && personCount(state.freshId) === "0",
        "crm_delete supprime un lead NOUVEAU sans trace sur son nom, la cascade nomme la personne",
        deleted.deleted.label,
      )
    }],
    ["logo : dépôt par curl", async (report) => {
      const done = await deposit(FIRST_LOGO)
      const stored = storedOf(done)
      state.firstLogo = stored.key
      report.check(
        done.ticket.command.includes("--upload-file") && done.ticket.maxBytes === FIRST_LOGO.length,
        "crm_upload rend l'adresse de dépôt et la commande curl",
        `${done.ticket.maxBytes} octets annoncés`,
      )
      report.check(
        done.first.exit === 0 && state.firstLogo.startsWith(`freelance/crm/entreprises/${names.companySlug}/logo-`) && state.firstLogo.endsWith(".png") && logoColumn() === state.firstLogo,
        "le PUT de curl range le logo dans le dossier de l'entreprise et l'attache à sa fiche",
        uploadDetail(done, state.firstLogo),
      )
      const file = await readAdminAsset(state.firstLogo)
      report.check(file.status === 200 && file.type === "image/png" && file.bytes.length > 0, "le logo se lit par la route gardée du bucket admin, en PNG", `${file.status} ${file.type}`)
      const replay = done.replay()
      report.check(
        replay.exit !== 0 && replay.body.includes("call the upload tool of its domain again") && logoColumn() === state.firstLogo,
        "🔍 la même adresse rejouée est refusée, elle dit de rappeler l'outil, le logo reste",
        replay.body.slice(0, 100),
      )
    }],
    ["logo : remplacement", async (report) => {
      const done = await deposit(SECOND_LOGO)
      const stored = storedOf(done)
      state.secondLogo = stored.key
      report.check(
        done.first.exit === 0 && state.secondLogo !== "" && state.secondLogo !== state.firstLogo && logoColumn() === state.secondLogo,
        "un second logo prend un autre nom et remplace le premier sur la fiche",
        uploadDetail(done, state.secondLogo),
      )
      report.check(
        stored.cascade.some((item) => item.entity === "file" && item.ids.includes(state.firstLogo)),
        "la réponse du dépôt nomme l'ancien logo dans sa cascade",
        stored.cascade.map((item) => `${item.entity}:${item.ids.length}`).join(","),
      )
      const [previous, current] = [await readAdminAsset(state.firstLogo), await readAdminAsset(state.secondLogo)]
      report.check(previous.status === 404 && current.status === 200, "l'ancien logo est retiré du bucket, le nouveau se lit", `${previous.status} ${current.status}`)
    }],
    ["logo : refus", async (report) => {
      const small = await deposit(TOO_SMALL_LOGO)
      report.check(
        small.first.exit !== 0 && small.first.body.includes("too small") && logoColumn() === state.secondLogo,
        "🔍 un logo de 16 px est refusé par curl avec sa raison, la fiche garde son logo",
        small.first.body.slice(0, 120),
      )
      const burned = small.replay()
      report.check(burned.exit !== 0 && burned.body.includes("call the upload tool of its domain again"), "🔍 le ticket du logo refusé est consommé", burned.body.slice(0, 100))

      const refusals = await Promise.all([
        refusalOf(call("crm_upload", { entity: "company", id: state.companyId, slot: "banner", contentType: "image/png", size: 1000 })),
        refusalOf(call("crm_upload", { entity: "company", id: state.companyId, slot: "logo", contentType: "application/pdf", size: 1000 })),
        refusalOf(call("crm_upload", { entity: "company", id: "inconnue", slot: "logo", contentType: "image/png", size: 1000 })),
      ])
      report.check(
        refusals[0]?.includes("logo") && refusals[1]?.includes("image/png") && refusals[2]?.includes("crm_search"),
        "🔍 crm_upload refuse un slot inconnu, un PDF et une entreprise absente, chacun avec sa consigne",
        refusals.map((refusal) => refusalDetail(refusal, 50)).join(" | "),
      )
    }],
    ["suppression de l'entreprise", async (report) => {
      const deleted = await call("crm_delete", deleteArgs("company", state.companyId, names.companyName))
      report.check(
        deleted.cascade.some((item) => item.entity === "file" && item.ids.includes(state.secondLogo))
          && count(`select count(*) from freelance."Company" where id = '${state.companyId}'`) === "0",
        "crm_delete supprime l'entreprise libérée et rend son logo dans la cascade",
        deleted.cascade.map((item) => `${item.entity}:${item.ids.length}`).join(","),
      )
      const gone = await readAdminAsset(state.secondLogo)
      report.check(gone.status === 404, "le fichier du logo est retiré du bucket", `${gone.status}`)
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    // Chaque étape passe même si la précédente a levé : une panne du serveur ne doit laisser aucune donnée de test
    const stage = async (label, step) => {
      try {
        await step()
      } catch (error) {
        report.check(false, `${label} : étape interrompue`, String(error).split("\n")[0])
      }
    }
    // Les personnes d'abord : l'outil refuse une entreprise qui en porte, puis il retire le logo du bucket avec elle
    await stage("suppression des personnes de test", () => sql(`DELETE FROM freelance."Person" WHERE name LIKE '${prefix} %'`))
    await stage("suppression de l'entreprise par l'outil", async () => {
      if (state.client && state.companyId && count(`select count(*) from freelance."Company" where id = '${state.companyId}'`) === "1") {
        await call("crm_delete", deleteArgs("company", state.companyId, names.companyName))
      }
    })
    await stage("fermeture du client MCP", () => state.client?.close())
    await stage("suppression de la clé par l'écran", () => deleteKey(names.key))
    await stage("nettoyage des données de test", () => purge(report))
    await stage("suppression du dossier temporaire", () => rmSync(tempDir, { recursive: true, force: true }))
    await stage("déconnexion de la session admin", async () => {
      const failure = await closeAdmin(session)
      report.check(failure === null, "déconnexion de la session admin", failure ?? "")
    })
  },
)
