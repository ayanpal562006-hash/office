/* =========================================================
   JANAKINFRA COMPANY LEAVE PORTAL
   Data and logins live in Supabase (see supabase/1_setup.sql).
   The database checks every permission. The checks in this file
   only decide what to show on the screen.
========================================================= */

// =========================================================
// 1. CONNECTION AND SHARED VALUES
// =========================================================
if (!window.supabase) alert("Cannot reach the server. Check your internet and try again.");
const isConfigured = /^https?:\/\//.test(SUPABASE_URL);
const db = isConfigured ? supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const ROLE_LABELS = { admin: "Head Manager", manager: "Manager", employee: "Employee" };

let currentUser = null;
let managersCanApprove = false;
let selectedPerson = null; // set when the Head Manager opens one person's leave
let shownRequests = [];    // the rows now in Company Leave Requests

// =========================================================
// 2. HELPER FUNCTIONS
// =========================================================
function getElement(id) {
    return document.getElementById(id);
}

function showMessage(message) {
    alert(message);
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
}

function formatDate(date) {
    return date ? date.split("-").reverse().join("/") : "";
}

function statusBadge(status) {
    return `<span class="status ${escapeHTML(status.toLowerCase())}">${escapeHTML(status)}</span>`;
}

// Each cell also gets its column name, which phones show next to the value.
function fillTable(tableId, rows, message) {
    const body = getElement(tableId);
    const labels = [...body.closest("table").querySelectorAll("th")].map(th => th.textContent);
    body.innerHTML = rows.length
        ? rows.join("")
        : `<tr><td colspan="${labels.length}">${message}</td></tr>`;
    if (!rows.length) return;
    [...body.rows].forEach(row =>
        [...row.cells].forEach((cell, i) => { cell.dataset.label = labels[i]; }));
}

// Turns a Supabase answer into data, or a readable error.
function check({ data, error, status }) {
    if (!error) return data;
    const text = error.message || "";
    if (/leave_no_overlap/.test(text)) {
        throw new Error("You already have a pending or approved leave for these dates.");
    }
    if (/Invalid login credentials/i.test(text)) throw new Error("Invalid Email or Password!");
    if (/Email not confirmed/i.test(text)) {
        throw new Error("Please open the confirmation link sent to your email first.");
    }
    if (/already registered/i.test(text)) throw new Error("Email already registered!");
    if (/Database error saving new user/i.test(text)) {
        throw new Error("This ID is already in use. Please check it and try again.");
    }
    if (/email rate limit exceeded/i.test(text)) {
        throw new Error("Too many emails were sent. Please try again in an hour.");
    }
    // The login has ended, so the database no longer knows who is asking.
    if (/JWT|permission denied/i.test(text)) {
        showLogin();
        throw new Error("Please log in again.");
    }
    // Blocked or deleted while the page was open.
    if (/row-level security/i.test(text)) {
        throw new Error("This account is not active. Please contact the Head Manager.");
    }
    // 500 and above: Supabase is paused or not working.
    if (/fetch|network/i.test(text) || (error.status ?? status) >= 500) {
        throw new Error("Cannot reach the server. Check your internet and try again.");
    }
    throw new Error(text || "Something went wrong. Please try again.");
}

// Runs an action, shows any error, and blocks double clicks on the button.
async function run(action, button) {
    if (button) button.disabled = true;
    try {
        return await action();
    } catch (error) {
        showMessage(error.message);
    } finally {
        if (button) button.disabled = false;
    }
}

function onSubmit(formId, action) {
    getElement(formId).addEventListener("submit", event => {
        event.preventDefault();
        run(action, event.submitter);
    });
}

// The server returns at most 1000 rows at a time, so ask until all have come.
async function fetchAll(makeQuery) {
    const all = [];
    while (true) {
        const part = check(await makeQuery().range(all.length, all.length + 999));
        all.push(...part);
        if (part.length < 1000) return all;
    }
}

function leaveQuery() {
    return db.from("leave_requests")
        .select("id, user_id, leave_type, start_date, end_date, days, reason, status, " +
                "review_note, reviewed_by_name, " +
                "person:profiles!leave_requests_user_id_fkey(name, employee_code, email, post, site)")
        .order("id", { ascending: false });
}

// =========================================================
// 3. LOGIN, REGISTER AND PASSWORD SCREENS
// =========================================================
function showOnly(screenId) {
    setMenu(false);
    ["loginPage", "registerPage", "newPasswordPage", "app"].forEach(id => {
        getElement(id).classList.toggle("hidden", id !== screenId);
    });
}

function showLogin() {
    currentUser = null;
    showOnly("loginPage");
}

getElement("showRegister").addEventListener("click", event => {
    event.preventDefault();
    labelRegistration();
    showOnly("registerPage");
});

getElement("showLogin").addEventListener("click", event => {
    event.preventDefault();
    showLogin();
});

document.querySelectorAll(".toggle-password").forEach(button => {
    button.addEventListener("click", () => {
        const input = getElement(button.dataset.for);
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        button.textContent = show ? "🙈" : "👁️";
        button.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
});

onSubmit("loginForm", async () => {
    check(await db.auth.signInWithPassword({
        email: getElement("loginEmail").value.trim(),
        password: getElement("loginPassword").value
    }));
    getElement("loginForm").reset();
    await openApplication();
});

// Sends a private link to the owner's email. Nobody else can reset it.
getElement("forgotPassword").addEventListener("click", event => {
    event.preventDefault();
    run(async () => {
        const email = getElement("loginEmail").value.trim();
        if (!email) {
            getElement("loginEmail").focus();
            throw new Error("Please enter your registered email first.");
        }
        check(await db.auth.resetPasswordForEmail(email, {
            redirectTo: location.origin + location.pathname
        }));
        showMessage("If this email is registered, a password reset link has been sent to it.");
    });
});

onSubmit("newPasswordForm", async () => {
    check(await db.auth.updateUser({ password: getElement("newPassword").value }));
    getElement("newPasswordForm").reset();
    showMessage("Password updated successfully!");
    await openApplication();
});

// =========================================================
// 4. REGISTRATION
// =========================================================
const REGISTRATION_LABELS = {
    regId:      ["ID", "ID"],
    regPost:    ["Post", "post"],
    regSite:    ["Site Location", "site location"],
    regContact: ["Contact Number", "contact number"]
};

// "Employee ID", "Manager ID", or only "ID" when nothing is chosen.
function labelRegistration() {
    const role = getElement("regRole").value ? ROLE_LABELS[getElement("regRole").value] + " " : "";
    getElement("registerTitle").textContent = role + "Registration";
    Object.entries(REGISTRATION_LABELS).forEach(([id, [label, hint]]) => {
        document.querySelector(`label[for="${id}"]`).textContent = role + label;
        getElement(id).placeholder = `Enter ${role.toLowerCase()}${hint}`;
    });
}

getElement("regRole").addEventListener("change", labelRegistration);
// "reset" comes just before the form is emptied, so wait a moment.
getElement("registerForm").addEventListener("reset", () => setTimeout(labelRegistration));

function checkContact(contact) {
    if (!/^[0-9]{10,15}$/.test(contact)) {
        throw new Error("Enter a valid contact number (10 to 15 digits).");
    }
}

async function createAccount(client, email, password, details) {
    checkContact(details.contact);
    const data = check(await client.auth.signUp({
        email, password, options: { data: details }
    }));
    // Supabase answers like this when the email already has an account.
    if (!data.user || data.user.identities?.length === 0) {
        throw new Error("Email already registered!");
    }
    return data.user;
}

onSubmit("registerForm", async () => {
    // Only a request: the database makes managers wait for the Head Manager.
    const requestedRole = getElement("regRole").value;
    await createAccount(db, getElement("regEmail").value.trim(), getElement("regPassword").value, {
        name: getElement("regName").value.trim(),
        employee_code: getElement("regId").value.trim(),
        post: getElement("regPost").value.trim(),
        site: getElement("regSite").value.trim(),
        contact: getElement("regContact").value.trim(),
        requested_role: requestedRole
    });
    await db.auth.signOut({ scope: "local" });
    getElement("registerForm").reset();
    showMessage(requestedRole === "manager"
        ? "Registration Successful! The Head Manager must accept your account before you can login."
        : "Employee Registration Successful! Please login.");
    showLogin();
});

getElement("clearFormBtn").addEventListener("click", () => {
    getElement("registerForm").reset();
});

// =========================================================
// 5. OPEN THE APPLICATION
// =========================================================
async function openApplication() {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return showLogin();

    const profile = check(await db.from("profiles").select("*")
        .eq("id", session.user.id).maybeSingle());

    if (!profile || profile.status !== "active") {
        await db.auth.signOut({ scope: "local" });
        showLogin();
        throw new Error(profile?.status === "waiting"
            ? "Your manager account is waiting for approval."
            : "This account is not active. Please contact the Head Manager.");
    }

    currentUser = profile;
    selectedPerson = null;
    managersCanApprove =
        check(await db.from("settings").select("managers_can_approve").single()).managers_can_approve;

    getElement("userInfo").innerHTML = `
        <h3>${escapeHTML(profile.name)}</h3>
        <p>${escapeHTML(profile.email)}</p>
        <small>${ROLE_LABELS[profile.role].toUpperCase()}</small>`;
    getElement("topUser").textContent = profile.role === "admin"
        ? ROLE_LABELS.admin
        : `${profile.name} (${ROLE_LABELS[profile.role]})`;
    getElement("profileBtn").textContent = [...profile.name.trim()][0]?.toUpperCase() ?? "";
    getElement("welcomeName").textContent = profile.name;

    renderNavigation();
    showOnly("app");
    await showPage("dashboard");
}

// =========================================================
// 6. MENU AND PAGES
// =========================================================
const PAGES = {
    dashboard:     { title: "Dashboard",              roles: ["admin", "manager", "employee"], load: renderDashboard },
    apply:         { title: "Apply for Leave",        roles: ["manager", "employee"],          load: prefillEmployeeDetails },
    history:       { title: "My Leave History",       roles: ["manager", "employee"],          load: renderHistory },
    team:          { title: "Company Leave Requests", roles: ["admin", "manager"],             load: renderRequests },
    employees:     { title: "Employee Management",    roles: ["admin"], load: () => renderPeople("employee", "employeesTable") },
    managers:      { title: "Manager Management",     roles: ["admin"], load: () => renderPeople("manager", "managersTable") },
    managerRequests: { title: "Manager Requests",     roles: ["admin"], load: renderManagerRequests },
    createManager: { title: "Create Manager",         roles: ["admin"], load: () => {} },
    reports:       { title: "Company Leave Reports",  roles: ["admin", "manager"],             load: renderReports },
    profile:       { title: "My Profile",             roles: ["admin", "manager", "employee"], load: renderProfile }
};

function renderNavigation() {
    getElement("navigation").innerHTML = Object.entries(PAGES)
        // My Profile opens from the round button in the top bar.
        .filter(([name, page]) => name !== "profile" && page.roles.includes(currentUser.role))
        .map(([name, page]) =>
            `<button type="button" class="nav-btn" data-page="${name}">${page.title}</button>`)
        .join("");
}

["navigation", "profileBtn"].forEach(id => {
    getElement(id).addEventListener("click", event => {
        const button = event.target.closest("[data-page]");
        if (!button) return;
        setMenu(false);
        selectedPerson = null;
        run(() => showPage(button.dataset.page));
    });
});

// The menu that slides in on phones. On computers it is always open.
function setMenu(open) {
    if (open === document.body.classList.contains("menu-open")) return;
    document.body.classList.toggle("menu-open", open);
    // Nothing behind the open menu can be pressed or reached with Tab.
    getElement("mainContent").inert = open;
    getElement("openMenuBtn").setAttribute("aria-expanded", open);
    const sidebar = getElement("sidebar");
    if (open) {
        sidebar.setAttribute("role", "dialog");
        sidebar.setAttribute("aria-modal", "true");
    } else {
        sidebar.removeAttribute("role");
        sidebar.removeAttribute("aria-modal");
    }
    getElement(open ? "closeMenuBtn" : "openMenuBtn").focus();
}

getElement("openMenuBtn").addEventListener("click", () => setMenu(true));
getElement("closeMenuBtn").addEventListener("click", () => setMenu(false));
getElement("menuShade").addEventListener("click", () => setMenu(false));
document.addEventListener("keydown", event => {
    if (event.key === "Escape") setMenu(false);
});
// Resizing to computer size, or turning the phone, closes the menu.
// The first line is the same phone size as in style.css.
["(max-width: 700px), (max-height: 500px) and (pointer: coarse)",
 "(orientation: portrait)"].forEach(size =>
    matchMedia(size).addEventListener("change", () => setMenu(false)));

async function showPage(name) {
    const page = PAGES[name];
    if (!page.roles.includes(currentUser.role)) throw new Error("Access Denied!");

    document.querySelectorAll(".page").forEach(section => {
        section.classList.toggle("hidden", section.id !== name);
    });
    document.querySelectorAll(".nav-btn").forEach(button => {
        button.classList.toggle("active", button.dataset.page === name);
    });
    getElement("pageTitle").textContent = page.title;
    await page.load();
}

// =========================================================
// 7. DASHBOARD
// =========================================================
function statCard(label, value) {
    return `<div class="stat-card"><h3>${label}</h3><h2>${value}</h2></div>`;
}

function statCards(stats) {
    return [
        ["Total Requests", stats.total],
        ["Pending", stats.pending],
        ["Approved", stats.approved],
        ["Rejected", stats.rejected],
        ["Approved Leave Days", stats.approved_days]
    ].map(([label, value]) => statCard(label, value)).join("");
}

async function getStats() {
    return check(await db.from("leave_stats").select("*").single());
}

async function renderDashboard() {
    const [stats, recent, managers] = await Promise.all([
        getStats(),
        leaveQuery().limit(10).then(check),
        currentUser.role === "admin" ? fetchAll(waitingManagersQuery) : null
    ]);
    getElement("statsGrid").innerHTML = statCards(stats) +
        (managers ? statCard("Manager Requests Waiting", managers.length) : "");
    fillTable("recentTable", recent.map(l => `
        <tr tabindex="0" data-leave="${l.id}">
            <td>${escapeHTML(l.person.name)}</td>
            <td>${escapeHTML(l.person.employee_code)}</td>
            <td>${escapeHTML(l.person.email)}</td>
            <td>${escapeHTML(l.person.post)}</td>
            <td>${escapeHTML(l.person.site)}</td>
            <td>${escapeHTML(l.leave_type)}</td>
            <td class="dates">${formatDate(l.start_date)} to<br>${formatDate(l.end_date)}</td>
            <td>${l.days}</td>
            <td>${statusBadge(l.status)}</td>
        </tr>`), "No leave requests found.");
}

// Opens the full list and shows one request there.
async function openLeave(id) {
    const page = currentUser.role === "employee" ? "history" : "team";
    selectedPerson = null;
    await showPage(page);
    const row = document.querySelector(`#${page} [data-leave="${id}"]`);
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.focus({ preventScroll: true });
    row.classList.add("opened");
    setTimeout(() => row.classList.remove("opened"), 2500);
}

["click", "keydown"].forEach(type => {
    getElement("recentTable").addEventListener(type, event => {
        const row = event.target.closest("[data-leave]");
        if (!row || (type === "keydown" && event.key !== "Enter")) return;
        run(() => openLeave(row.dataset.leave));
    });
});

// =========================================================
// 8. APPLY FOR LEAVE
// =========================================================
function prefillEmployeeDetails() {
    getElement("employeeName").value = currentUser.name;
    getElement("employeeId").value = currentUser.employee_code;
    getElement("employeeEmail").value = currentUser.email;
    getElement("employeePost").value = currentUser.post;
    getElement("employeeSite").value = currentUser.site;
}

onSubmit("leaveForm", async () => {
    const start = getElement("startDate").value;
    const end = getElement("endDate").value;
    const reason = getElement("leaveReason").value.trim();
    if (end < start) throw new Error("End date cannot be earlier than start date!");
    if (!reason) throw new Error("Please give a reason for the leave.");

    check(await db.from("leave_requests").insert({
        leave_type: getElement("leaveType").value,
        start_date: start,
        end_date: end,
        reason
    }));
    getElement("leaveForm").reset();
    showMessage("Leave Request Submitted Successfully!");
    await showPage("history");
});

// =========================================================
// 9. MY LEAVE HISTORY
// =========================================================
async function renderHistory() {
    const leaves = await fetchAll(() => leaveQuery().eq("user_id", currentUser.id));
    fillTable("historyTable", leaves.map(l => `
        <tr tabindex="-1" data-leave="${l.id}">
            <td>${escapeHTML(l.person.name)}</td>
            <td>${escapeHTML(l.person.employee_code)}</td>
            <td>${escapeHTML(l.person.email)}</td>
            <td>${escapeHTML(l.person.post)}</td>
            <td>${escapeHTML(l.person.site)}</td>
            <td>${escapeHTML(l.leave_type)}</td>
            <td class="dates">${formatDate(l.start_date)}</td>
            <td class="dates">${formatDate(l.end_date)}</td>
            <td>${l.days}</td>
            <td>${escapeHTML(l.reason)}</td>
            <td>${statusBadge(l.status)}</td>
            <td>${escapeHTML(l.review_note)}</td>
        </tr>`), "No Leave History Found.");
}

// =========================================================
// 10. LEAVE REQUESTS: APPROVE / REJECT
// =========================================================
async function renderRequests() {
    const person = selectedPerson;
    const leaves = await fetchAll(() =>
        person ? leaveQuery().eq("user_id", person.id) : leaveQuery());

    getElement("requestsHeading").textContent =
        person ? `Leave Requests: ${person.name}` : "Company Leave Requests";
    getElement("showAllRequests").classList.toggle("hidden", !person);

    const canDecide = l => l.status === "Pending" && l.user_id !== currentUser.id &&
        (currentUser.role === "admin" || managersCanApprove);

    shownRequests = leaves;
    fillTable("requestsTable", leaves.map(l => `
        <tr tabindex="-1" data-leave="${l.id}">
            <td>${escapeHTML(l.person.name)}</td>
            <td>${escapeHTML(l.person.employee_code)}</td>
            <td>${escapeHTML(l.person.email)}</td>
            <td>${escapeHTML(l.person.post)}</td>
            <td>${escapeHTML(l.person.site)}</td>
            <td>${escapeHTML(l.leave_type)}</td>
            <td class="dates">${formatDate(l.start_date)} to<br>${formatDate(l.end_date)}</td>
            <td>${l.days}</td>
            <td>${escapeHTML(l.reason)}</td>
            <td>${statusBadge(l.status)}</td>
            <td>${canDecide(l) ? `
                <button type="button" class="small-btn approve" data-id="${l.id}" data-decision="Approved">Approve</button>
                <button type="button" class="small-btn reject" data-id="${l.id}" data-decision="Rejected">Reject</button>`
                : l.status === "Pending" ? "Waiting for Head Manager"
                : escapeHTML(l.reviewed_by_name) +
                  (l.review_note ? `<br><small>${escapeHTML(l.review_note)}</small>` : "")}</td>
        </tr>`), "No Leave Requests Found.");
}

function leaveDetails(leave) {
    return [
        ["Name", leave.person.name],
        ["Leave type", leave.leave_type],
        ["Dates", `${formatDate(leave.start_date)} to ${formatDate(leave.end_date)}`],
        ["Days", leave.days],
        ["Reason", leave.reason]
    // One line each, so typed text cannot look like another detail.
    ].map(([label, value]) => `${label}: ${String(value).replace(/\s+/g, " ")}`).join("\n");
}

getElement("requestsTable").addEventListener("click", event => {
    const button = event.target.closest("[data-decision]");
    if (!button) return;
    const { id, decision } = button.dataset;
    const details = leaveDetails(shownRequests.find(l => l.id === Number(id)));

    let note = "";
    if (decision === "Rejected") {
        note = prompt(`Reject this leave?\n\n${details}\n\nReason for rejecting (the employee will see this):`);
        if (note === null) return;
    } else if (!confirm(`Approve this leave?\n\n${details}`)) {
        return;
    }
    run(async () => {
        try {
            check(await db.rpc("review_leave", { leave_id: Number(id), decision, note }));
            showMessage(`Leave ${decision} Successfully!`);
        } finally {
            await renderRequests();
        }
    }, button);
});

getElement("showAllRequests").addEventListener("click", () => {
    selectedPerson = null;
    run(renderRequests);
});

// =========================================================
// 11. EMPLOYEES AND MANAGERS, WITH THEIR LEAVE COUNTS
// =========================================================
async function renderPeople(role, tableId) {
    const people = await fetchAll(() =>
        db.from("people_summary").select("*").eq("role", role)
            .neq("status", "waiting").order("name").order("id"));

    fillTable(tableId, people.map(p => `
        <tr>
            <td>${escapeHTML(p.employee_code)}</td>
            <td>${escapeHTML(p.name)}${p.status === "active" ? "" : "<br><small>(blocked)</small>"}</td>
            <td>${escapeHTML(p.email)}</td>
            <td>${escapeHTML(p.post)}</td>
            <td>${escapeHTML(p.site)}</td>
            <td>${escapeHTML(p.contact)}</td>
            <td>${p.requested}</td>
            <td>${p.granted}</td>
            <td>${p.rejected}</td>
            <td>${p.waiting}</td>
            <td>${p.days_this_year}</td>
            <td>${p.days_taken}</td>
            <td>
                <button type="button" class="small-btn" data-view="${p.id}" data-name="${escapeHTML(p.name)}">View leave</button>
                <button type="button" class="small-btn ${p.status === "active" ? "reject" : "approve"}"
                    data-active="${p.status !== "active"}" data-person="${p.id}" data-name="${escapeHTML(p.name)}">
                    ${p.status === "active" ? "Block" : "Unblock"}</button>
                <button type="button" class="small-btn reject" data-delete="${p.id}" data-name="${escapeHTML(p.name)}">Delete</button>
            </td>
        </tr>`), role === "manager" ? "No Managers Found." : "No Employees Found.");
}

["employees", "managers"].forEach(page => {
    getElement(page + "Table").addEventListener("click", event => {
        const button = event.target.closest("button");
        if (!button) return;
        const { view, person, active, name, delete: deleteId } = button.dataset;

        if (view) {
            selectedPerson = { id: view, name };
            return run(() => showPage("team"), button);
        }
        if (deleteId) {
            if (!confirm(`Delete ${name} permanently? This cannot be undone.`)) return;
            return run(async () => {
                check(await db.rpc("delete_person", { person: deleteId }));
                await PAGES[page].load();
            }, button);
        }
        const unblock = active === "true";
        if (!confirm(unblock ? `Let ${name} use the portal again?`
                             : `Block ${name}? They will not be able to use the portal. Their records stay.`)) return;
        run(async () => {
            check(await db.rpc("set_person_active", { person, is_active: unblock }));
            await PAGES[page].load();
        }, button);
    });
});

// People who registered as a manager and wait for the Head Manager.
function waitingManagersQuery() {
    return db.from("profiles").select("id, name, employee_code, post, site, contact, email")
        .eq("status", "waiting").order("created_at").order("id");
}

async function renderManagerRequests() {
    const people = await fetchAll(waitingManagersQuery);
    fillTable("managerRequestsTable", people.map(p => `
        <tr>
            <td>${escapeHTML(p.name)}</td>
            <td>${escapeHTML(p.employee_code)}</td>
            <td>${escapeHTML(p.post)}</td>
            <td>${escapeHTML(p.site)}</td>
            <td>${escapeHTML(p.contact)}</td>
            <td>${escapeHTML(p.email)}</td>
            <td>${[["accept_manager", "approve", "Accept as Manager"],
                   ["accept_employee", "", "Accept as Employee"],
                   ["refuse", "reject", "Refuse"]].map(([answer, style, label]) => `
                <button type="button" class="small-btn ${style}" data-answer="${answer}"
                    data-person="${p.id}" data-name="${escapeHTML(p.name)}">${label}</button>`).join("")}
            </td>
        </tr>`), "No Manager Requests Found.");
}

getElement("managerRequestsTable").addEventListener("click", event => {
    const button = event.target.closest("[data-answer]");
    if (!button) return;
    const { answer, person, name } = button.dataset;
    const question = {
        accept_manager: `Accept ${name} as a manager?`,
        accept_employee: `Accept ${name} as an employee, not as a manager?`,
        refuse: `Refuse ${name}? They will not be able to use the portal.`
    }[answer];
    if (!confirm(question)) return;
    run(async () => {
        try {
            check(await db.rpc("decide_manager_request", { person, decision: answer }));
            showMessage(answer === "refuse" ? "Request Refused!" : "Account Accepted Successfully!");
        } finally {
            await renderManagerRequests();
        }
    }, button);
});

// =========================================================
// 12. CREATE MANAGER ACCOUNT
// =========================================================
onSubmit("managerForm", async () => {
    // A separate connection, so the Head Manager stays logged in.
    const signUpClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false,
                detectSessionInUrl: false, storageKey: "create-manager" }
    });
    const user = await createAccount(signUpClient,
        getElement("managerEmail").value.trim(), getElement("managerPassword").value, {
            name: getElement("managerName").value.trim(),
            employee_code: getElement("managerId").value.trim(),
            post: "Manager",
            site: getElement("managerSite").value.trim(),
            contact: getElement("managerContact").value.trim()
        });
    check(await db.rpc("make_manager", { person: user.id }));
    getElement("managerForm").reset();
    showMessage("Manager Account Created Successfully!");
    await showPage("managers");
});

// =========================================================
// 13. REPORTS
// =========================================================
async function renderReports() {
    getElement("reportContent").innerHTML =
        `<div class="stats-grid">${statCards(await getStats())}</div>`;
}

getElement("downloadReport").addEventListener("click", event => run(async () => {
    const leaves = await fetchAll(leaveQuery);
    if (!leaves.length) throw new Error("No Leave Data Available!");

    const rows = [
        ["Employee Name", "Employee ID", "Employee Email", "Employee Post", "Employee Site Location",
         "Leave Type", "Start Date", "End Date", "Days", "Reason", "Status", "Reviewed By", "Review Note"],
        ...leaves.map(l => [l.person.name, l.person.employee_code, l.person.email, l.person.post,
            l.person.site, l.leave_type, l.start_date, l.end_date, l.days, l.reason, l.status,
            l.reviewed_by_name, l.review_note])
    ];
    const cell = value => {
        let text = String(value ?? "");
        // Stops Excel from running typed text as a formula.
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    link.download = "Janakinfra_Leave_Report.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}, event.currentTarget));

// =========================================================
// 14. PROFILE
// =========================================================
function renderProfile() {
    const line = (label, value) =>
        `<p><strong>${label}:</strong> ${escapeHTML(value || "-")}</p>`;
    getElement("profileContent").innerHTML = `
        <div class="profile-details">
            <h3>${escapeHTML(currentUser.name)}</h3>
            ${line("ID", currentUser.employee_code)}
            ${line("Email", currentUser.email)}
            ${line("Role", ROLE_LABELS[currentUser.role])}
            ${line("Post", currentUser.post)}
            ${line("Site Location", currentUser.site)}
            ${line("Contact Number", currentUser.contact)}
        </div>`;
}

// =========================================================
// 15. LOGOUT AND START
// =========================================================
getElement("logoutBtn").addEventListener("click", () => {
    if (!confirm("Are you sure you want to logout?")) return;
    run(async () => {
        await db.auth.signOut({ scope: "local" });
        showLogin();
    });
});

if (!isConfigured) {
    showLogin();
    showMessage("Setup is not finished: add the Supabase URL and publishable key in config.js.");
} else {
    // True when the page was opened from a password reset email.
    const fromResetEmail = /type=recovery/.test(location.hash);
    db.auth.onAuthStateChange(event => {
        if (event === "PASSWORD_RECOVERY") showOnly("newPasswordPage");
        if (event === "SIGNED_OUT" && currentUser) showLogin();
    });
    if (!fromResetEmail) run(openApplication);
}
