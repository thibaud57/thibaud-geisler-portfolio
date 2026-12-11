// Parcours d'un agent qui supprime et dépose des fichiers par le serveur MCP du portfolio, sur l'app lancée et le bucket R2 de dev :
// tag et projet de test supprimés par `portfolio_delete` (libellé vérifié, projet publié refusé, projet archivé retiré avec sa couverture),
// couverture déposée par `portfolio_upload` puis la commande `curl` rendue, CV français remplacé puis rétabli, revalidation par ETag.
// Le CV d'origine est lu avant le dépôt et redéposé en fin de passage, même après un échec : le bucket de dev retrouve ses octets.
// L'app renumérote les listes de projets et de tags à chaque écriture : l'ordre des fiches existantes est comparé avant et après.

import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  apiKeyScreens, BASE, callTool, connectMcp, play, refusalDetail, refusalOf, runPrefix, sampleErrors, sql, openAdmin, closeAdmin,
} from "./_common.mjs"

const CV_KEY = "documents/cv/cv-thibaud-geisler-fr.pdf"
// Plafond d'un dépôt (MAX_ASSET_BYTES) : un CV d'origine plus lourd ne se rétablirait pas
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
// PNG d'un pixel : un fichier réel pour la détection du type par les octets
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64")

const session = await openAdmin()
const { page, errors } = session
const { createKey, deleteKey } = apiKeyScreens(page)

const prefix = runPrefix()
const names = {
  key: `${prefix} depot`,
  companySlug: `${prefix}-acme`,
  companyName: `${prefix} Acme`,
  freeTagSlug: `${prefix}-libre`,
  freeTagName: `${prefix} Tag libre`,
  usedTagSlug: `${prefix}-lie`,
  usedTagName: `${prefix} Tag lié`,
  projectSlug: `${prefix}-projet`,
  projectTitle: `${prefix} Plateforme data`,
}
const state = {
  key: "", client: null, companyId: "", freeTagId: "", usedTagId: "", projectId: "", coverKey: "",
  cvOriginal: null, cvReplaced: false,
}
const tempDir = mkdtempSync(join(tmpdir(), "portfolio-verify-depot-"))

// Ordre d'affichage des projets et des tags qui ne sont pas ceux du passage : une suppression ne doit rien dérégler
const existingOrders = () =>
  sql(`
    SELECT (SELECT coalesce(string_agg(id || ':' || "displayOrder", ',' ORDER BY id), '') FROM public."Project" WHERE slug NOT LIKE '${prefix}-%')
      || '|' || (SELECT coalesce(string_agg(id || ':' || "displayOrder", ',' ORDER BY id), '') FROM public."Tag" WHERE slug NOT LIKE '${prefix}-%');
  `)
const ordersBefore = existingOrders()

const call = (name, args) => callTool(state.client, name, args)
const deleteArgs = (entity, id, label) => ({ entity, id, label })

// Lecture publique d'un asset, avec ou sans `If-None-Match`
async function readAsset(key, ifNoneMatch) {
  const response = await fetch(`${BASE}/api/assets/${key}`, { headers: ifNoneMatch ? { "If-None-Match": ifNoneMatch } : {} })
  return {
    status: response.status,
    etag: response.headers.get("etag"),
    cache: response.headers.get("cache-control"),
    type: response.headers.get("content-type"),
    bytes: Buffer.from(await response.arrayBuffer()),
  }
}

// Dépôt comme l'agent le fait : un ticket par `portfolio_upload`, puis `curl --upload-file` sur l'adresse rendue (jamais affichée)
async function deposit(args, bytes) {
  const file = join(tempDir, "depot.bin")
  writeFileSync(file, bytes)
  const ticket = await call("portfolio_upload", { ...args, size: bytes.length })
  const curl = (target) => {
    const run = spawnSync("curl", ["--silent", "--fail-with-body", "--upload-file", file, target], { encoding: "utf8" })
    return { exit: run.status, body: run.stdout }
  }
  const first = curl(ticket.uploadUrl)
  return { ticket, first, replay: () => curl(ticket.uploadUrl) }
}

const storedKey = ({ first }) => (first.exit === 0 ? JSON.parse(first.body).key : "")

// Le CV d'origine repasse par le même chemin que l'agent : ticket, puis curl. Un second essai prend un ticket neuf (le premier est à usage unique)
async function restoreCv(report) {
  if (!state.cvReplaced) return
  const { bytes, etag } = state.cvOriginal
  let cause = ""
  for (const attempt of [1, 2]) {
    try {
      const done = await deposit({ file: "cv-fr", contentType: "application/pdf" }, bytes)
      const current = await readAsset(CV_KEY)
      if (done.first.exit === 0 && current.bytes.equals(bytes)) {
        report.check(true, "le CV d'origine est rétabli dans le bucket de dev, octet pour octet", `${current.bytes.length} octets, essai ${attempt}`)
        return
      }
      cause = `curl code ${done.first.exit}, CV relu de ${current.bytes.length} octets`
    } catch (error) {
      cause = String(error).split("\n")[0]
    }
  }
  // Hors du dossier temporaire que le scénario supprime : le propriétaire peut le redéposer à la main
  const saved = join(mkdtempSync(join(tmpdir(), "portfolio-verify-cv-")), "cv-fr-original.pdf")
  writeFileSync(saved, bytes)
  report.check(false, "le CV d'origine n'est pas rétabli : le CV du bucket de dev reste la fixture du passage", `${CV_KEY}, ${bytes.length} octets, ETag ${etag}, ${cause}`)
  report.note(`octets d'origine enregistrés dans ${saved} : les redéposer par portfolio_upload (file cv-fr) puis curl`)
}

// Retire par SQL ce que le passage a laissé, dans l'ordre des clés étrangères : projet, tag, entreprise, clé
function purge(report) {
  const likeName = `'${prefix} %'`
  const likeSlug = `'${prefix}-%'`
  // Un projet resté en base (échec en cours de route) part par SQL : son fichier de couverture reste au bucket, à retirer par l'écran Assets
  const leftover = sql(`select coalesce(string_agg("coverFilename", ','), '') from public."Project" where slug like ${likeSlug} and "coverFilename" is not null`)
  if (leftover) report.note(`fichier de couverture à retirer par l'écran Assets : ${leftover}`)
  sql(`
    DELETE FROM public."Project" WHERE slug LIKE ${likeSlug};
    DELETE FROM public."Tag" WHERE slug LIKE ${likeSlug};
    DELETE FROM freelance."Company" WHERE slug LIKE ${likeSlug};
    DELETE FROM auth.apikey WHERE name LIKE ${likeName};
  `)
  const left = sql(`
    SELECT (SELECT count(*) FROM public."Project" WHERE slug LIKE ${likeSlug})
      || ' ' || (SELECT count(*) FROM public."Tag" WHERE slug LIKE ${likeSlug})
      || ' ' || (SELECT count(*) FROM freelance."Company" WHERE slug LIKE ${likeSlug})
      || ' ' || (SELECT count(*) FROM auth.apikey WHERE name LIKE ${likeName});
  `)
  report.check(left === "0 0 0 0", "nettoyage : aucun projet, tag, entreprise ni clé restant", left)
  report.check(existingOrders() === ordersBefore, "l'ordre des projets et tags existants est celui d'avant le passage")
}

await play(
  "agents-portfolio-suppression-depot",
  [
    ["clé et client MCP", async (report) => {
      state.key = await createKey(names.key, "Portfolio")
      state.client = await connectMcp("portfolio", state.key)
      const { tools } = await state.client.listTools()
      const toolNames = tools.map((tool) => tool.name)
      report.check(
        toolNames.includes("portfolio_delete") && toolNames.includes("portfolio_upload"),
        "le domaine portfolio liste portfolio_delete et portfolio_upload",
        `${toolNames.length} outils`,
      )
    }],
    ["tag libre supprimé", async (report) => {
      const tag = await call("portfolio_create", {
        entity: "tag",
        data: { slug: names.freeTagSlug, nameFr: names.freeTagName, nameEn: names.freeTagName, kind: "EXPERTISE" },
      })
      state.freeTagId = tag.id

      const mismatch = await refusalOf(call("portfolio_delete", deleteArgs("tag", state.freeTagId, `${names.freeTagName} autre`)))
      const stillThere = sql(`select count(*) from public."Tag" where id = '${state.freeTagId}'`)
      report.check(
        mismatch !== null && mismatch.includes(names.freeTagName) && stillThere === "1",
        "portfolio_delete refuse un libellé différent de celui du tag et nomme le bon, le tag reste",
        refusalDetail(mismatch, 120),
      )

      // Les espaces autour du libellé sont ignorés
      const deleted = await call("portfolio_delete", deleteArgs("tag", state.freeTagId, ` ${names.freeTagName} `))
      const left = sql(`select count(*) from public."Tag" where id = '${state.freeTagId}'`)
      report.check(
        deleted.deleted.id === state.freeTagId && left === "0",
        "portfolio_delete supprime le tag inutilisé sur son libellé exact",
        deleted.deleted.label,
      )
      const gone = await refusalOf(call("portfolio_fetch", { entity: "tag", id: state.freeTagId }))
      report.check(gone !== null, "portfolio_fetch ne retrouve plus le tag supprimé", refusalDetail(gone, 80))
    }],
    ["projet et tag lié", async (report) => {
      const tag = await call("portfolio_create", {
        entity: "tag",
        data: { slug: names.usedTagSlug, nameFr: names.usedTagName, nameEn: names.usedTagName, kind: "EXPERTISE" },
      })
      state.usedTagId = tag.id
      const crm = await connectMcp("crm", state.key)
      const company = await callTool(crm, "crm_create", {
        entity: "company",
        data: { slug: names.companySlug, name: names.companyName, types: ["CLIENT_FINAL"] },
      })
      await crm.close()
      state.companyId = company.id
      const project = await call("portfolio_create", {
        entity: "project",
        data: {
          slug: names.projectSlug,
          titleFr: names.projectTitle,
          titleEn: names.projectTitle,
          descriptionFr: "Projet fictif de vérification.",
          descriptionEn: "Fictional verification project.",
          type: "CLIENT",
          formats: ["CLI"],
          companyId: state.companyId,
          workMode: "REMOTE",
          tagIds: [state.usedTagId],
        },
      })
      state.projectId = project.id

      const refusal = await refusalOf(call("portfolio_delete", deleteArgs("tag", state.usedTagId, names.usedTagName)))
      const stillThere = sql(`select count(*) from public."Tag" where id = '${state.usedTagId}'`)
      report.check(
        refusal !== null && refusal.includes(names.projectTitle) && stillThere === "1",
        "portfolio_delete refuse un tag porté par un projet et le liste, le tag reste",
        refusalDetail(refusal, 120),
      )
    }],
    ["couverture du projet : dépôt par curl", async (report) => {
      const done = await deposit({ entity: "project", id: state.projectId, slot: "cover", contentType: "image/png" }, PNG)
      state.coverKey = storedKey(done)
      report.check(
        done.ticket.command.includes("--upload-file") && done.ticket.maxBytes === PNG.length,
        "portfolio_upload rend l'adresse de dépôt et la commande curl",
        `${done.ticket.maxBytes} octets annoncés`,
      )
      const column = sql(`select "coverFilename" from public."Project" where id = '${state.projectId}'`)
      report.check(
        done.first.exit === 0 && state.coverKey.startsWith(`projets/client/${names.projectSlug}/cover-`) && column === state.coverKey,
        "le PUT de curl range la couverture dans le dossier du projet et l'attache à la fiche",
        state.coverKey,
      )
      const replay = done.replay()
      report.check(
        replay.exit !== 0 && replay.body.includes("call the upload tool of its domain again"),
        "🔍 la même adresse rejouée est refusée, elle dit de rappeler l'outil",
        replay.body.slice(0, 100),
      )
      const reused = sql(`select "coverFilename" from public."Project" where id = '${state.projectId}'`)
      report.check(reused === state.coverKey, "🔍 le refus n'a rien réécrit : la couverture est celle du premier dépôt")
    }],
    ["couverture : pas de revalidation", async (report) => {
      const first = await readAsset(state.coverKey)
      const revalidated = await readAsset(state.coverKey, first.etag)
      report.check(
        first.status === 200 && first.type === "image/png" && Boolean(first.etag) && first.bytes.equals(PNG),
        "GET /api/assets/<couverture> rend 200, le PNG déposé et son ETag",
        `${first.status} ${first.type}`,
      )
      // La revalidation ne vaut que pour une clé fixe : une clé de projet, au nom lié au contenu, reste servie en entier
      report.check(
        revalidated.status === 200 && revalidated.bytes.equals(PNG),
        "🔍 If-None-Match avec l'ETag de la couverture : 200 et non 304",
        `${revalidated.status}`,
      )
      report.note(`Cache-Control d'une clé de projet en dev : ${first.cache} (le cache d'un an est celui du build de production, couvert par le test de la route)`)
    }],
    ["CV : lecture avant dépôt", async (report) => {
      const original = await readAsset(CV_KEY)
      const isPdf = original.bytes.subarray(0, 5).toString() === "%PDF-"
      report.check(
        original.status === 200 && isPdf && Boolean(original.etag) && original.bytes.length <= MAX_UPLOAD_BYTES,
        "le CV français du bucket de dev se lit, en PDF d'au plus 8 Mio : il pourra être rétabli",
        `${original.status}, ${original.bytes.length} octets`,
      )
      if (!(original.status === 200 && isPdf && original.bytes.length <= MAX_UPLOAD_BYTES)) throw new Error("CV d'origine non rétablissable : dépôt non joué")
      state.cvOriginal = original
      const revalidated = await readAsset(CV_KEY, original.etag)
      report.check(
        revalidated.status === 304 && revalidated.bytes.length === 0,
        "If-None-Match avec l'ETag du CV : 304 sans corps",
        `${revalidated.status}`,
      )
    }],
    ["CV : remplacement par curl", async (report) => {
      const replacement = Buffer.from(`%PDF-1.4\n% Acme fixture ${prefix}\n%%EOF\n`)
      state.cvReplaced = true
      const done = await deposit({ file: "cv-fr", contentType: "application/pdf" }, replacement)
      report.check(
        done.first.exit === 0 && storedKey(done) === CV_KEY,
        "le PUT de curl remplace le CV français sur sa clé fixe",
        storedKey(done),
      )
      const stale = await readAsset(CV_KEY, state.cvOriginal.etag)
      const fresh = await readAsset(CV_KEY, stale.etag)
      report.check(
        stale.status === 200 && stale.bytes.equals(replacement) && stale.etag !== state.cvOriginal.etag,
        "If-None-Match avec l'ancien ETag : 200, le nouveau fichier et un autre ETag",
        `${stale.status}`,
      )
      report.check(fresh.status === 304, "If-None-Match avec le nouvel ETag : 304", `${fresh.status}`)
      const wrongType = await refusalOf(
        call("portfolio_upload", { file: "cv-fr", contentType: "image/png", size: 10 }),
      )
      report.check(
        wrongType !== null && wrongType.includes("application/pdf"),
        "🔍 portfolio_upload refuse un autre type que le PDF pour le CV et nomme le bon",
        refusalDetail(wrongType, 100),
      )
    }],
    ["suppression d'un projet publié refusée", async (report) => {
      await call("portfolio_update", { entity: "project", id: state.projectId, fields: { status: "PUBLISHED" } })
      const refusal = await refusalOf(call("portfolio_delete", deleteArgs("project", state.projectId, names.projectTitle)))
      const cover = sql(`select "coverFilename" from public."Project" where id = '${state.projectId}'`)
      const file = await readAsset(state.coverKey)
      report.check(
        refusal !== null && refusal.includes("PUBLISHED") && refusal.includes("archive it first") && cover === state.coverKey && file.status === 200,
        "portfolio_delete refuse un projet publié et dit de l'archiver, projet et couverture restent",
        refusalDetail(refusal, 120),
      )
    }],
    ["suppression d'un projet archivé", async (report) => {
      await call("portfolio_update", { entity: "project", id: state.projectId, fields: { status: "ARCHIVED" } })
      const mismatch = await refusalOf(call("portfolio_delete", deleteArgs("project", state.projectId, `${names.projectTitle} autre`)))
      const stillThere = sql(`select count(*) from public."Project" where id = '${state.projectId}'`)
      report.check(
        mismatch !== null && mismatch.includes(names.projectTitle) && stillThere === "1",
        "🔍 portfolio_delete refuse un libellé différent de celui du projet, le projet reste",
        refusalDetail(mismatch, 120),
      )

      const deleted = await call("portfolio_delete", deleteArgs("project", state.projectId, names.projectTitle))
      const cascaded = deleted.cascade.some((item) => item.entity === "file" && item.ids.includes(state.coverKey))
      const left = sql(`select count(*) from public."Project" where id = '${state.projectId}'`)
      report.check(
        deleted.deleted.id === state.projectId && cascaded && left === "0",
        "portfolio_delete supprime le projet archivé et rend sa couverture dans la cascade",
        deleted.cascade.map((item) => `${item.entity}:${item.ids.length}`).join(","),
      )
      const gone = await readAsset(state.coverKey)
      report.check(gone.status === 404, "le fichier de la couverture n'est plus servi, il est retiré du bucket", `${gone.status}`)

      const freed = await call("portfolio_delete", deleteArgs("tag", state.usedTagId, names.usedTagName))
      report.check(freed.deleted.id === state.usedTagId, "le tag que portait le projet se supprime ensuite", freed.deleted.label)
      report.check(existingOrders() === ordersBefore, "l'ordre d'affichage des projets et tags existants est inchangé")
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    // Chaque étape passe même si la précédente a levé : une panne du serveur ne doit laisser ni le CV remplacé ni les données de test
    const stage = async (label, step) => {
      try {
        await step()
      } catch (error) {
        report.check(false, `${label} : étape interrompue`, String(error).split("\n")[0])
      }
    }
    await stage("rétablissement du CV", () => restoreCv(report))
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
