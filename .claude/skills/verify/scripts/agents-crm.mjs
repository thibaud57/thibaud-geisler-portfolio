// Parcours d'un agent sur le serveur MCP du CRM : refus sans clé, clé limitée au CRM créée par l'écran, entreprise et
// lead créés et retrouvés par les outils, vus dans l'admin, entité légale et qualification écrites par les outils, entité
// légale refusée sur une entreprise « Ma société », candidat de sourcing créé, écarté puis refusé à la recréation, refus
// sur le domaine portfolio, suppression de la clé.
// La valeur de la clé reste en mémoire du script.

import {
  apiKeyScreens, callTool, companyId, connectMcp, initializeStatus, isoDay, play, refusalDetail as detail, refusalOf, runPrefix,
  searchRows, sql, openAdmin, closeAdmin, sampleErrors,
} from "./_common.mjs"

const session = await openAdmin()
const { page, errors, screens } = session
const { keyRow, createKey, deleteKey } = apiKeyScreens(page)

const prefix = runPrefix()
const names = {
  // Sans le nom d'un domaine : la ligne de la clé ne doit citer « CRM » que par ses domaines
  key: `${prefix} agent`,
  companySlug: `${prefix}-acme`,
  companyName: `${prefix} Acme`,
  person: `${prefix} Verify Exemple`,
  legalName: `${prefix} Acme SAS`,
  candidateCompany: `${prefix} Globex`,
  candidateSource: `https://jobs.example.com/${prefix}`,
  ownerName: `${prefix} Ma société`,
  ownerSlug: `${prefix}-ma-societe`,
}
const legalAddress = { street: "1 rue de l'Exemple", postalCode: "75001", city: "Paris", country: "FR" }
const candidate = {
  entity: "sourcing-candidate",
  data: {
    companyName: names.candidateCompany,
    title: "Mission de vérification",
    family: "OFFRE_MISSION",
    signalType: "OFFRE_POSTE",
    occurredOn: isoDay(new Date()),
    relevance: "HAUTE",
    matchReason: "Candidat de test du passage de vérification.",
    sourceUrl: names.candidateSource,
  },
}
const state = { key: "", client: null, companyId: "", leadId: "", candidateId: "" }
const prefillButtons = () => page.locator("form:visible").getByRole("button", { name: "Pré-remplir" })

await play(
  "agents-crm",
  [
    ["sans clé", async (report) => {
      const status = await initializeStatus("crm", "")
      report.check(status === 401, "initialize sur /api/mcp/crm sans clé refusé", String(status))
    }],
    ["clé du CRM", async (report) => {
      state.key = await createKey(names.key)
      report.check(state.key.startsWith("tgp_"), "la modale affiche une clé préfixée tgp_, une seule fois")
      const row = keyRow(names.key)
      const text = (await row.count()) === 1 ? await row.innerText() : ""
      report.check(
        /crm/i.test(text) && !/portfolio/i.test(text) && !(await page.locator("body").innerText()).includes(state.key),
        "la liste montre la clé limitée au CRM, sans sa valeur",
      )
    }],
    ["outils crm", async (report) => {
      state.client = await connectMcp("crm", state.key)
      const { tools } = await state.client.listTools()
      const toolNames = tools.map((tool) => tool.name)
      report.check(
        ["crm_search", "crm_fetch", "crm_query", "crm_create", "crm_update"].every((name) => toolNames.includes(name)),
        "le domaine crm liste ses outils de lecture et d'écriture",
        `${toolNames.length} outils`,
      )
    }],
    ["création par les outils crm", async (report) => {
      const company = await callTool(state.client, "crm_create", {
        entity: "company",
        data: { slug: names.companySlug, name: names.companyName, types: ["CLIENT_FINAL"] },
      })
      state.companyId = company.id
      const lead = await callTool(state.client, "crm_create", {
        entity: "lead",
        data: { name: names.person, origin: "OUTBOUND", email: `${prefix}@example.com`, companyId: state.companyId },
      })
      state.leadId = lead.id
      report.check(Boolean(state.companyId && state.leadId), "crm_create crée l'entreprise puis le lead", company.slug)

      const found = await callTool(state.client, "crm_search", { query: prefix, entities: ["company", "lead"], limit: 50 })
      const hits = found.results.map((hit) => `${hit.entity}:${hit.id}`)
      report.check(
        hits.includes(`company:${state.companyId}`) && hits.includes(`lead:${state.leadId}`),
        "crm_search retrouve l'entreprise et le lead par le préfixe du passage",
        `${found.results.length} résultats`,
      )

      const fetched = await callTool(state.client, "crm_fetch", { entity: "lead", id: state.leadId })
      report.check(fetched.name === names.person, "crm_fetch relit le lead créé", fetched.name)
    }],
    ["fiches dans l'admin", async (report) => {
      const companies = await searchRows(page, "/admin/entreprises", names.companySlug)
      report.check((await companies.count()) === 1, "l'entreprise créée par l'outil figure dans /admin/entreprises", names.companyName)
      const leads = await searchRows(page, "/admin/leads", names.person)
      report.check((await leads.count()) === 1, "le lead créé par l'outil figure dans /admin/leads", names.person)
    }],
    ["entité légale par les outils crm", async (report) => {
      await callTool(state.client, "crm_update", {
        entity: "company",
        id: state.companyId,
        fields: { legalEntity: { name: names.legalName, address: legalAddress } },
      })
      await screens.openForm(`/admin/entreprises/${state.companyId}`)
      const form = page.locator("form:visible").filter({ has: page.locator('input[name="legalEntityName"]') })
      const read = await Promise.all(
        ["legalEntityName", "legalEntityStreet", "legalEntityPostalCode", "legalEntityCity"].map((name) =>
          form.locator(`input[name="${name}"]`).inputValue(),
        ),
      )
      report.check(
        read.join("|") === [names.legalName, legalAddress.street, legalAddress.postalCode, legalAddress.city].join("|"),
        "crm_update écrit l'entité légale, relue dans la card Entité légale du formulaire de l'entreprise",
        read.join(" | "),
      )
      const country = await form.getByRole("combobox", { name: "Pays", exact: true }).innerText()
      report.check(country.includes("France"), "la card affiche le pays du siège écrit par l'outil", country)
      const refusal = await refusalOf(
        callTool(state.client, "crm_update", { entity: "company", id: state.companyId, fields: { legalEntity: { name: names.legalName } } }),
      )
      report.check(refusal !== null, "sonde : une entité légale sans adresse est refusée", detail(refusal, 80))
      report.check((await prefillButtons().count()) === 1, "le formulaire d'une entreprise cliente offre « Pré-remplir »")
    }],
    ["société du propriétaire", async (report) => {
      // Une entreprise du passage typée « Ma société » : la fiche de la société du propriétaire des données de dev n'est pas lue
      await screens.createCompany({ name: names.ownerName, slug: names.ownerSlug, type: "Ma société" })
      const ownerId = companyId(names.ownerSlug)
      const refusal = await refusalOf(
        callTool(state.client, "crm_update", {
          entity: "company",
          id: ownerId,
          fields: { legalEntity: { name: `${names.ownerName} SAS`, address: legalAddress } },
        }),
      )
      report.check(
        refusal?.includes("The owner's own company (type MA_SOCIETE") ?? false,
        "crm_update de l'entité légale d'une entreprise « Ma société » refusé",
        detail(refusal, 100),
      )
      await screens.openForm(`/admin/entreprises/${ownerId}`)
      const legalName = await page.locator("form:visible").locator('input[name="legalEntityName"]').inputValue()
      report.check(
        (await prefillButtons().count()) === 0 && legalName === "",
        "son formulaire n'offre pas « Pré-remplir » et son entité légale reste vide",
        legalName,
      )
    }],
    ["qualification par les outils crm", async (report) => {
      await callTool(state.client, "crm_update", {
        entity: "lead",
        id: state.leadId,
        fields: { budgetPoints: 3, authorityPoints: 2 },
      })
      const fetched = await callTool(state.client, "crm_fetch", { entity: "lead", id: state.leadId })
      report.check(
        fetched.budgetPoints === 3 && fetched.authorityPoints === 2 && fetched.score === 5,
        "crm_update de deux points : crm_fetch rend les points et le score calculé 5",
        `score ${fetched.score}`,
      )
      const refusal = await refusalOf(callTool(state.client, "crm_update", { entity: "lead", id: state.leadId, fields: { score: 9 } }))
      report.check(refusal !== null, "sonde : un score écrit directement est refusé", detail(refusal, 80))
    }],
    ["candidat de sourcing par les outils crm", async (report) => {
      state.candidateId = (await callTool(state.client, "crm_create", candidate)).id
      const queried = await callTool(state.client, "crm_query", {
        entity: "sourcing-candidate",
        filters: { status: "A_TRIER" },
        limit: 50,
      })
      const row = queried.rows.find((item) => item.id === state.candidateId)
      report.check(
        row?.companyName === names.candidateCompany && row.status === "A_TRIER" && row.freshness === "RECENT",
        "crm_query liste le candidat créé, À trier, signal récent",
        row ? `${row.status} ${row.freshness}` : "absent",
      )

      const triage = { entity: "sourcing-candidate", id: state.candidateId, fields: { status: "ECARTE" } }
      await callTool(state.client, "crm_update", triage)
      const discarded = await callTool(state.client, "crm_fetch", { entity: "sourcing-candidate", id: state.candidateId })
      report.check(discarded.status === "ECARTE", "crm_update écarte le candidat, crm_fetch le relit Écarté", discarded.status)

      const again = await refusalOf(callTool(state.client, "crm_update", { ...triage, fields: { status: "GARDE" } }))
      report.check(again !== null, "sonde : un candidat déjà trié ne se trie pas deux fois", detail(again, 80))

      const recreated = await refusalOf(callTool(state.client, "crm_create", candidate))
      report.check(
        recreated !== null && recreated.includes(state.candidateId) && recreated.includes("ECARTE"),
        "la même source recréée est refusée avec l'id et le statut Écarté du candidat",
        detail(recreated, 100),
      )
    }],
    ["clé du CRM sur portfolio", async (report) => {
      const status = await initializeStatus("portfolio", state.key)
      report.check(status === 403, "la clé limitée au CRM est refusée sur /api/mcp/portfolio", String(status))
    }],
    ["suppression de la clé", async (report) => {
      await state.client.close()
      await deleteKey(names.key)
      report.check((await keyRow(names.key).count()) === 0, "la clé disparaît de la liste après confirmation")
      const status = await initializeStatus("crm", state.key)
      report.check(status === 401, "la clé supprimée est refusée sur /api/mcp/crm", String(status))
    }],
    ["console", async (report) => {
      report.check(errors.length === 0, "aucune erreur de console émise par l'app", sampleErrors(errors))
    }],
  ],
  async (report) => {
    // Avant la déconnexion : une panne du serveur ne doit pas empêcher de retirer les données.
    // Ordre des clés étrangères : lead, personne, entreprise, entité légale, adresse, clé
    const likePerson = `'${prefix} %'`
    const likeSlug = `'${prefix}-%'`
    const likeSource = `'https://jobs.example.com/${prefix}%'`
    try {
      // Aucun écran ne supprime un candidat de sourcing : il part ici, par sa source.
      // L'entité légale écrite par crm_update survit à son entreprise (SetNull) : elle part
      // par son slug, puis son siège, dont l'id est lu avant qu'elle disparaisse.
      sql(`
        DELETE FROM freelance."SourcingCandidate" WHERE "sourceUrl" LIKE ${likeSource} OR "companyName" LIKE ${likePerson};
        DELETE FROM freelance."Lead" WHERE "personId" IN (SELECT id FROM freelance."Person" WHERE name LIKE ${likePerson});
        DELETE FROM freelance."Person" WHERE name LIKE ${likePerson};
        DELETE FROM freelance."Company" WHERE slug LIKE ${likeSlug};
        CREATE TEMP TABLE run_addresses AS SELECT "addressId" AS id FROM public."LegalEntity" WHERE slug LIKE ${likeSlug} AND "addressId" IS NOT NULL;
        DELETE FROM public."LegalEntity" WHERE slug LIKE ${likeSlug};
        DELETE FROM public."Address" WHERE id IN (SELECT id FROM run_addresses);
        DELETE FROM auth.apikey WHERE name LIKE ${likePerson};
      `)
      const left = sql(`
        SELECT (SELECT count(*) FROM freelance."Person" WHERE name LIKE ${likePerson})
          || ' ' || (SELECT count(*) FROM freelance."Company" WHERE slug LIKE ${likeSlug})
          || ' ' || (SELECT count(*) FROM public."LegalEntity" WHERE slug LIKE ${likeSlug})
          || ' ' || (SELECT count(*) FROM auth.apikey WHERE name LIKE ${likePerson})
          || ' ' || (SELECT count(*) FROM freelance."SourcingCandidate" WHERE "sourceUrl" LIKE ${likeSource} OR "companyName" LIKE ${likePerson});
      `)
      report.check(left === "0 0 0 0 0", "nettoyage : aucune personne, entreprise, entité légale, clé ni candidat restant", left)
    } finally {
      const failure = await closeAdmin(session)
      report.check(failure === null, "déconnexion de la session admin", failure ?? "")
    }
  },
)
