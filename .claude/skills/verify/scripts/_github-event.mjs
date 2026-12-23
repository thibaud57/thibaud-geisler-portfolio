// Événement `pull_request` fictif de la GitHub App, signé comme GitHub le signe et envoyé à l'app lancée.

import { createHmac } from "node:crypto"

import { BASE } from "./_common.mjs"

// Envoie l'événement et rend le statut HTTP. `secret` : une autre valeur que celle de l'app donne une signature fausse
export async function sendPullRequestEvent({
  repo,
  branch,
  number,
  action = "opened",
  merged = false,
  at = new Date(),
  base = "develop",
  headRepo = repo,
  secret = process.env.GITHUB_WEBHOOK_SECRET,
}) {
  if (!secret) throw new Error("GITHUB_WEBHOOK_SECRET absent de l'environnement")
  const body = JSON.stringify({
    action,
    pull_request: {
      number,
      html_url: `https://github.com/${repo}/pull/${number}`,
      merged,
      updated_at: at.toISOString(),
      head: { ref: branch, repo: { full_name: headRepo } },
      base: { ref: base, repo: { full_name: repo } },
    },
  })
  const response = await fetch(`${BASE}/api/webhooks/github`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-GitHub-Event": "pull_request",
      "X-Hub-Signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
    },
    body,
  })
  return response.status
}
