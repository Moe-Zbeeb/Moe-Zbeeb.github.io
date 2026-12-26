"use strict"

const endpoint = "https://nightshift-gpu-queue.mhmdzbyb829.chatgpt.site/api/student"
const storageKey = "nightshift.student.receipt.v1"
const get = (id) => document.getElementById(id)
const form = get("job-form")
const editor = get("prompt")
const links = get("links")
const quantity = get("quantity")
const nameInput = get("job-name")
const runtime = get("runtime")
const heading = document.querySelector("h1")
const subtitle = get("subtitle")
const originalSubtitle = subtitle.cloneNode(true)
const template = [
  "[Describe the experiment and what you want to learn.]",
  "Use [repository revision and entry point].",
  "Set up [runtime and dependency file].",
  "Read [dataset, split and relative path].",
  "Run [command or exact steps, settings and random seed].",
  "Save [artifacts and output paths].",
  "Verify [metric, expected output or stopping condition].",
]
const blanks = template.map((line) => line.slice(line.indexOf("["), line.indexOf("]") + 1))
const maxLinks = 12
let receipt = ""
let stored = false
let submissionId = ""
let historyVersion = 0
let busy = false

function display(id, text) {
  const element = get(id)
  element.textContent = text
  element.hidden = !text
}

function readReceipt() {
  try {
    const saved = localStorage.getItem(storageKey)
    if (/^[a-f0-9]{64}$/.test(saved)) {
      receipt = saved
      stored = true
    }
  } catch {}
}

function ensureReceipt() {
  if (receipt) return
  readReceipt()
  if (receipt) return
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  receipt = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  try {
    localStorage.setItem(storageKey, receipt)
    stored = true
  } catch {}
}

async function request(input) {
  const response = await fetch(endpoint, {
    method: "POST",
    mode: "cors",
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, receipt }),
    signal: AbortSignal.timeout?.(120000),
  })
  if (response.status === 201) {
    void response.text().catch(() => {})
    return
  }
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(data?.error || "Could not reach Nightshift. Please try again.")
  return data
}

function message(error) {
  return error instanceof TypeError || error.name === "TimeoutError"
    ? "Couldn’t confirm the update. Check My requests before trying again."
    : error.message
}

function normalize(value) {
  const clean = value.trim()
  return /^[a-z\d-]+(?:\.[a-z\d-]+)+(?:[/?#]|$)/i.test(clean) ? "https://" + clean : clean
}

function validateLink(input) {
  input.value = normalize(input.value)
  input.setCustomValidity("")
  if (!input.value) return true
  try {
    const url = new URL(input.value)
    const sensitive = Array.from(url.searchParams.keys()).some((key) =>
      /^(token|access_token|auth_token|apikey|api_key|private_token|x-amz-signature)$/i.test(key),
    )
    if (
      input.value.length <= 2048 &&
      /^https:\/\//i.test(input.value) &&
      !/[\s\\]/.test(input.value) &&
      !url.username &&
      !url.password &&
      !sensitive
    )
      return true
  } catch {}
  input.setCustomValidity("Use an HTTPS link without credentials or access tokens.")
  return false
}

function rows() {
  return Array.from(links.querySelectorAll(".resourceRow"))
}

function labelLinks() {
  const list = rows()
  list.forEach((row, index) => {
    const input = row.querySelector("input")
    const remove = row.querySelector("button")
    input.id = index ? "resource-" + index : "first-link"
    input.placeholder = index ? "https://…" : "Hugging Face, GitHub, etc."
    input.setAttribute("aria-label", "Resource link " + (index + 1))
    remove.hidden = list.length === 1
    remove.setAttribute("aria-label", "Remove resource link " + (index + 1))
  })
  get("add-link").hidden = list.length >= maxLinks
}

function addLink(after, value = "") {
  const row = after.cloneNode(true)
  row.querySelector("input").value = value
  after.after(row)
  return row
}

get("add-link").onclick = () => {
  const list = rows()
  if (list.length >= maxLinks) return
  const row = addLink(list.at(-1))
  labelLinks()
  row.querySelector("input").focus()
}

links.addEventListener("click", (event) => {
  const button = event.target.closest(".remove-link")
  if (!button) return
  const row = button.closest(".resourceRow")
  const next = row.nextElementSibling || row.previousElementSibling
  row.remove()
  labelLinks()
  next.querySelector("input").focus()
})

links.addEventListener("focusout", (event) => {
  if (event.target.name === "link") validateLink(event.target)
})

links.addEventListener("paste", (event) => {
  const input = event.target
  if (input.name !== "link") return
  const values = [
    ...new Set(event.clipboardData.getData("text").split(/\r?\n/).map(normalize).filter(Boolean)),
  ]
  if (values.length <= 1) return
  event.preventDefault()
  if (rows().length + values.length - 1 > maxLinks) {
    input.setCustomValidity("Use up to 12 links, one per line.")
    input.reportValidity()
    return
  }
  input.value = values[0]
  validateLink(input)
  let last = input.closest(".resourceRow")
  for (const value of values.slice(1)) {
    last = addLink(last, value)
    validateLink(last.querySelector("input"))
  }
  labelLinks()
  links.querySelector("input:invalid")?.reportValidity()
})

function hasBlanks() {
  return blanks.some((blank) => editor.value.includes(blank))
}

function updateGuide() {
  for (const id of ["use-template", "example-template"]) {
    get(id).hidden = hasBlanks()
    get(id).textContent = editor.value.trim() ? "Add template" : "Use template"
  }
  if (!editor.value) editor.rows = 3
}

function insertGuide() {
  if (get("sample").open) get("sample").close()
  const prefix = editor.value.trim() ? editor.value.trim() + "\n\n" : ""
  const full = prefix + template.slice(prefix ? 1 : 0).join("\n")
  if (full.length > editor.maxLength) {
    editor.setCustomValidity("Shorten your instructions before adding the template.")
    editor.reportValidity()
    return
  }
  editor.setCustomValidity("")
  editor.value = full
  editor.rows = 10
  updateGuide()
  editor.focus()
  editor.setSelectionRange(full.indexOf("[", prefix.length), full.indexOf("]", prefix.length) + 1)
}

get("help").onclick = () => get("guide").showModal()
get("example").onclick = () => get("sample").showModal()
get("back").onclick = () => get("sample").close()
get("use-template").onclick = get("example-template").onclick = insertGuide
for (const close of document.querySelectorAll("dialog .close")) {
  close.onclick = () => close.closest("dialog").close()
}
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.onclick = (event) => {
    if (event.target === dialog) dialog.close()
  }
}

function minutes() {
  return Number(runtime.value === "custom" ? get("minutes").value : runtime.value)
}

function calculate() {
  const count = Number(quantity.value)
  const custom = runtime.value === "custom"
  get("duration").hidden = !custom
  get("minutes").disabled = !custom
  get("model-help").hidden = get("model").value !== "Other"
  get("minus").disabled = count <= 1
  get("plus").disabled = count >= 99
  const total = count * minutes()
  const hours = total > 0 ? Number((total / 60).toFixed(2)) : "–"
  const unit = document.createElement("span")
  unit.textContent = total === 60 ? "GPU-hour" : "GPU-hours"
  get("estimate").replaceChildren(hours + " ", unit)
}

get("plus").onclick = () => {
  quantity.stepUp()
  calculate()
}
get("minus").onclick = () => {
  quantity.stepDown()
  calculate()
}
form.addEventListener("input", (event) => {
  event.target.setCustomValidity("")
  if (event.target === editor) updateGuide()
  if (event.target.closest(".resources")) calculate()
})

form.addEventListener("submit", async (event) => {
  event.preventDefault()
  if (busy) return
  const data = new FormData(form)
  if (!nameInput.value.trim()) nameInput.setCustomValidity("Enter a job name.")
  if (!data.get("requester").trim()) form.elements.requester.setCustomValidity("Enter your name.")
  if (!editor.value.trim() || hasBlanks())
    editor.setCustomValidity("Fill in the instructions and replace each part of the template.")
  for (const input of links.querySelectorAll("input")) validateLink(input)
  if (!form.reportValidity()) return
  display("submit-error", "")
  busy = true
  get("submit").disabled = true
  get("submit").textContent = "Submitting…"
  try {
    ensureReceipt()
    submissionId ||= crypto.randomUUID()
    const resources = rows()
      .map((row) => row.querySelector("input").value)
      .filter(Boolean)
    const payload = {
      action: "create",
      id: submissionId,
      name: nameInput.value.trim(),
      requester: data.get("requester").trim(),
      email: data.get("email").trim(),
      website: data.get("website"),
      instructions: editor.value.trim(),
      link: [...new Set(resources)].join("\n"),
      model: get("model").value,
      quantity: Number(quantity.value),
      minutes: minutes(),
    }
    form.inert = true
    await request(payload)
    submissionId = ""
    form.reset()
    rows()
      .slice(1)
      .forEach((row) => row.remove())
    labelLinks()
    updateGuide()
    calculate()
    showHistory("Request saved. I’ll review it before starting the run.")
  } catch (error) {
    display("submit-error", message(error))
  } finally {
    form.inert = false
    busy = false
    get("submit").disabled = false
    get("submit").textContent = "Submit request"
  }
})

function element(tag, text, className) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (className) el.className = className
  return el
}

function confirmAction(title, description, action, callback) {
  const dialog = get("confirm")
  get("confirm-title").textContent = title
  get("confirm-text").textContent = description
  get("cancel").onclick = () => dialog.close()
  get("confirm-action").textContent = action
  get("confirm-action").onclick = () => {
    dialog.close()
    callback()
  }
  dialog.showModal()
}

function renderJob(job) {
  const row = element("article", "", "record")
  const top = element("div", "", "record-heading")
  top.append(element("h3", job.name), element("span", job.status, "status " + job.status))
  const meta = element("div", "", "record-meta")
  const date = new Date(job.created).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
  const usage = job.quantity * job.minutes
  meta.append(
    element("span", "Submitted " + date),
    element("span", Number((usage / 60).toFixed(2)) + (usage === 60 ? " GPU-hour" : " GPU-hours")),
  )
  if (job.night) meta.append(element("span", "Run date " + job.night + " ET"))
  if (job.status === "Pending") {
    const button = element("button", "Withdraw", "textButton")
    button.type = "button"
    button.onclick = () =>
      confirmAction("Withdraw request?", job.name + " will leave the review queue.", "Withdraw", async () => {
        button.disabled = true
        try {
          await request({ action: "withdraw", id: job.id, revision: job.revision })
          await loadHistory("Request withdrawn.")
        } catch (error) {
          display("history-error", message(error))
          button.disabled = false
        }
      })
    meta.append(button)
  }
  row.append(top, meta)
  if (job.note) row.append(element("p", job.note))
  if (job.result && /^https:\/\//i.test(job.result)) {
    const result = element("a", "Open results")
    result.href = job.result
    result.rel = "noreferrer"
    row.append(result)
  }
  return row
}

async function loadHistory(notice = "") {
  const version = ++historyVersion
  display("saved", notice)
  display("history-error", "")
  const jobs = get("jobs")
  get("refresh").disabled = true
  get("forget").hidden = !receipt
  get("storage-hint").textContent =
    receipt && !stored
      ? "Browser storage is unavailable. Keep this tab open to see updates."
      : "Anyone using this browser profile can see these updates. Clearing site data removes access on this device."
  jobs.replaceChildren(element("p", "Loading requests…", "empty"))
  try {
    const data = receipt ? await request({ action: "list" }) : { jobs: [] }
    if (version !== historyVersion) return
    if (data.jobs.length) {
      jobs.replaceChildren(...data.jobs.map(renderJob))
    } else {
      const empty = element("div", "", "empty")
      const create = element("button", "New request", "secondary")
      create.onclick = showForm
      empty.append(
        element("h2", "No requests in this browser"),
        element("p", "Submit a job to track it here."),
        create,
      )
      jobs.replaceChildren(empty)
    }
  } catch (error) {
    if (version !== historyVersion) return
    jobs.replaceChildren()
    display("history-error", message(error))
  } finally {
    if (version === historyVersion) get("refresh").disabled = false
  }
}

function changeView(historyOpen, navigate = true) {
  form.hidden = historyOpen
  get("disclosure").hidden = historyOpen
  get("history").hidden = !historyOpen
  get("new-request").removeAttribute("aria-current")
  get("my-requests").removeAttribute("aria-current")
  get(historyOpen ? "my-requests" : "new-request").setAttribute("aria-current", "page")
  heading.textContent = historyOpen ? "My requests" : "Request GPU time"
  if (historyOpen) subtitle.textContent = "Track jobs submitted from this browser."
  else subtitle.replaceChildren(...originalSubtitle.cloneNode(true).childNodes)
  const hash = historyOpen ? "#queue" : "#request"
  if (navigate && location.hash !== hash) history.pushState(null, "", hash)
  heading.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

function showForm() {
  changeView(false)
  historyVersion++
}

function showHistory(notice = "") {
  changeView(true)
  void loadHistory(notice)
}

get("new-request").onclick = showForm
get("my-requests").onclick = () => showHistory()
get("refresh").onclick = () => loadHistory()
get("forget").onclick = () =>
  confirmAction(
    "Forget this browser?",
    "Your jobs will stay in the queue, but you won’t be able to reopen their updates from this browser.",
    "Forget",
    () => {
      try {
        localStorage.removeItem(storageKey)
      } catch {}
      receipt = ""
      stored = false
      submissionId = ""
      void loadHistory()
    },
  )
window.addEventListener("hashchange", () => {
  if (location.hash === "#queue") showHistory()
  else if (location.hash === "#request") showForm()
  else if (form.hidden) changeView(false, false)
})
window.addEventListener("storage", (event) => {
  if (event.key !== storageKey && event.key !== null) return
  receipt = ""
  stored = false
  readReceipt()
  if (!get("history").hidden) void loadHistory()
})
readReceipt()
updateGuide()
calculate()
get("submit").disabled = false
if (location.hash === "#queue") showHistory()
