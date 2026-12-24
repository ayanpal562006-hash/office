
/* =========================================================
   JANAKINFRA COMPANY LEAVE PORTAL
   Complete JavaScript
   Admin | Manager | Employee
========================================================= */

// =========================================================
// 1. LOCAL STORAGE AND GLOBAL VARIABLES
// =========================================================
async function getLeaves() {
    const res = await fetch("/api/leaves");
    return res.json();
}

const USERS_KEY = "janakinfra_users";
const LEAVES_KEY = "janakinfra_leaves";
const SESSION_KEY = "janakinfra_session";

let currentUser = null;

// =========================================================
// 2. HELPER FUNCTIONS
// =========================================================

function getElement(id) {
    return document.getElementById(id);
}

function getUsers() {
    return JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
}

function saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function getLeaves() {
    return JSON.parse(localStorage.getItem(LEAVES_KEY) || "[]");
}

function saveLeaves(leaves) {
    localStorage.setItem(LEAVES_KEY, JSON.stringify(leaves));
}

function showMessage(message) {
    alert(message);
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function formatDate(date) {
    if (!date) return "";
    return new Date(date + "T00:00:00").toLocaleDateString("en-IN");
}

// =========================================================
// 3. INITIALIZE DEFAULT ADMIN
// =========================================================

function initializePortal() {

    let users = getUsers();

    const adminExists = users.some(
        user => user.role === "admin"
    );

    if (!adminExists) {

        users.push({
            id: "ADMIN001",
            name: "System Administrator",
            email: "admin@janakinfra.com",
            password: "Admin@123",
            role: "admin",
            post: "Administrator",
            site: "Head Office",
            contact: "0000000000"
        });

        saveUsers(users);
    }

    if (!localStorage.getItem(LEAVES_KEY)) {
        saveLeaves([]);
    }

    // Restore previous login session
    const session = JSON.parse(
        localStorage.getItem(SESSION_KEY) || "null"
    );

    if (session) {

        const user = getUsers().find(
            u => u.email === session.email &&
                 u.role === session.role
        );

        if (user) {
            currentUser = user;
            showApplication();
            return;
        }

        localStorage.removeItem(SESSION_KEY);
    }

    showLogin();
}

// =========================================================
// 4. LOGIN AND REGISTER PAGE
// =========================================================

function showLogin() {

    getElement("loginPage").classList.remove("hidden");
    getElement("registerPage").classList.add("hidden");
    getElement("app").classList.add("hidden");
}

function showRegister() {

    getElement("loginPage").classList.add("hidden");
    getElement("registerPage").classList.remove("hidden");
}

getElement("showRegister").addEventListener("click", function(e) {

    e.preventDefault();
    showRegister();

});

getElement("showLogin").addEventListener("click", function(e) {

    e.preventDefault();
    showLogin();

});

// =========================================================
// 5. PASSWORD SHOW / HIDE
// =========================================================

function togglePassword() {

    const password = getElement("loginPassword");
    const icon = getElement("togglePassword");

    if (password.type === "password") {

        password.type = "text";
        icon.textContent = "🙈";

    } else {

        password.type = "password";
        icon.textContent = "👁️";
    }
}

// =========================================================
// 6. FORGOT PASSWORD
// =========================================================

function forgotPassword() {

    const email = getElement("loginEmail")
        .value.trim().toLowerCase();

    if (!email) {

        showMessage("Please enter your registered email first.");
        getElement("loginEmail").focus();
        return;
    }

    const users = getUsers();

    const user = users.find(
        u => u.email.toLowerCase() === email
    );

    if (!user) {

        showMessage("Email address is not registered.");
        return;
    }

    const newPassword = prompt(
        "DEMO PASSWORD RESET\nEnter your new password:"
    );

    if (newPassword === null) return;

    if (newPassword.length < 6) {

        showMessage("Password must contain at least 6 characters.");
        return;
    }

    user.password = newPassword;

    saveUsers(users);

    showMessage("Password updated successfully!");
}

// =========================================================
// 7. LOGIN FUNCTION
// =========================================================

getElement("loginForm").addEventListener("submit", function(e) {

    e.preventDefault();

    const email = getElement("loginEmail")
        .value.trim().toLowerCase();

    const password = getElement("loginPassword").value;

    const user = getUsers().find(
        u => u.email.toLowerCase() === email &&
             u.password === password
    );

    if (!user) {

        showMessage("Invalid Email or Password!");
        return;
    }

    currentUser = user;

    localStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
            email: user.email,
            role: user.role
        })
    );

    getElement("loginForm").reset();

    showApplication();

});

// =========================================================
// 8. EMPLOYEE REGISTRATION
// =========================================================

getElement("registerForm").addEventListener("submit", function(e) {

    e.preventDefault();

    const name = getElement("regName").value.trim();
    const id = getElement("regId").value.trim();
    const post = getElement("regPost").value.trim();
    const site = getElement("regSite").value.trim();
    const contact = getElement("regContact").value.trim();
    const email = getElement("regEmail").value.trim().toLowerCase();
    const password = getElement("regPassword").value;

    let users = getUsers();

    // Check duplicate email
    if (users.some(u => u.email.toLowerCase() === email)) {

        showMessage("Email already registered!");
        return;
    }

    // Check duplicate employee ID
    if (users.some(u => u.id.toLowerCase() === id.toLowerCase())) {

        showMessage("Employee ID already exists!");
        return;
    }

    // Validate contact number
    if (!/^[0-9]{10,15}$/.test(contact)) {

        showMessage("Enter a valid contact number.");
        return;
    }

    if (password.length < 6) {

        showMessage("Password must contain at least 6 characters.");
        return;
    }

    const newEmployee = {

        id: id,
        name: name,
        post: post,
        site: site,
        contact: contact,
        email: email,
        password: password,
        role: "employee"

    };

    users.push(newEmployee);

    saveUsers(users);

    getElement("registerForm").reset();

    showMessage("Employee Registration Successful!");

    showLogin();

});

// =========================================================
// 9. CLEAR REGISTRATION FORM
// =========================================================

getElement("clearFormBtn").addEventListener("click", function() {

    getElement("registerForm").reset();

});

// =========================================================
// 10. SHOW MAIN APPLICATION
// =========================================================

function showApplication() {

    getElement("loginPage").classList.add("hidden");
    getElement("registerPage").classList.add("hidden");
    getElement("app").classList.remove("hidden");

    renderUserInfo();

    renderNavigation();

    showPage("dashboard");

}

// =========================================================
// 11. USER INFORMATION
// =========================================================

function renderUserInfo() {

    getElement("userInfo").innerHTML = `

        <h3>${escapeHTML(currentUser.name)}</h3>

        <p>${escapeHTML(currentUser.email)}</p>

        <small>${escapeHTML(currentUser.role.toUpperCase())}</small>

    `;

    getElement("topUser").textContent =
        currentUser.name + " (" + currentUser.role + ")";

    getElement("welcomeName").textContent = currentUser.name;

}

// =========================================================
// 12. ROLE BASED NAVIGATION
// =========================================================

function renderNavigation() {

    let menu = [];

    if (currentUser.role === "admin") {

        menu = [
            ["Dashboard", "dashboard"],
            ["Company Leave Requests", "team"],
            ["Employee Management", "employees"],
            ["Manager Management", "managers"],
            ["Create Manager", "createManager"],
            ["Company Reports", "reports"],
            ["My Profile", "profile"]
        ];

    }

    else if (currentUser.role === "manager") {

        menu = [
            ["Dashboard", "dashboard"],
            ["Apply for Leave", "apply"],
            ["My Leave History", "history"],
            ["Team Leave Requests", "team"],
            ["Company Reports", "reports"],
            ["My Profile", "profile"]
        ];

    }

    else {

        menu = [
            ["Dashboard", "dashboard"],
            ["Apply for Leave", "apply"],
            ["My Leave History", "history"],
            ["My Profile", "profile"]
        ];
    }

    getElement("navigation").innerHTML = menu.map(item => `

        <button type="button"
            class="nav-btn"
            data-page="${item[1]}">

            ${item[0]}

        </button>

    `).join("");

    document.querySelectorAll(".nav-btn").forEach(button => {

        button.addEventListener("click", function() {

            showPage(this.dataset.page);

        });

    });

}

// =========================================================
// 13. PAGE NAVIGATION
// =========================================================

const pageTitles = {

    dashboard: "Dashboard",
    apply: "Apply for Leave",
    history: "My Leave History",
    team: "Company Leave Requests",
    employees: "Employee Management",
    managers: "Manager Management",
    createManager: "Create Manager",
    reports: "Company Leave Reports",
    profile: "My Profile"

};

const allowedPages = {

    admin: [
        "dashboard",
        "team",
        "employees",
        "managers",
        "createManager",
        "reports",
        "profile"
    ],

    manager: [
        "dashboard",
        "apply",
        "history",
        "team",
        "reports",
        "profile"
    ],

    employee: [
        "dashboard",
        "apply",
        "history",
        "profile"
    ]

};

function showPage(pageName) {

    if (!allowedPages[currentUser.role]?.includes(pageName)) {

        showMessage("Access Denied!");
        return;
    }

    document.querySelectorAll(".page").forEach(page => {

        page.classList.add("hidden");

    });

    getElement(pageName).classList.remove("hidden");

    getElement("pageTitle").textContent =
        pageTitles[pageName];

    document.querySelectorAll(".nav-btn").forEach(button => {

        button.classList.toggle(
            "active",
            button.dataset.page === pageName
        );

    });

    switch (pageName) {

        case "dashboard":
            renderDashboard();
            break;

        case "apply":
            prefillEmployeeDetails();
            break;

        case "history":
            renderHistory();
            break;

        case "team":
            renderRequests();
            break;

        case "employees":
            renderEmployees();
            break;

        case "managers":
            renderManagers();
            break;

        case "reports":
            renderReports();
            break;

        case "profile":
            renderProfile();
            break;

    }

}

// =========================================================
// 14. DASHBOARD STATISTICS
// =========================================================

function renderDashboard() {

    let leaves = getLeaves();

    if (currentUser.role === "employee") {

        leaves = leaves.filter(
            l => l.employeeEmail === currentUser.email
        );
    }

    const total = leaves.length;

    const pending = leaves.filter(
        l => l.status === "Pending"
    ).length;

    const approved = leaves.filter(
        l => l.status === "Approved"
    ).length;

    const rejected = leaves.filter(
        l => l.status === "Rejected"
    ).length;

    getElement("statsGrid").innerHTML = `

        <div class="stat-card">
            <h3>Total Requests</h3>
            <h2>${total}</h2>
        </div>

        <div class="stat-card">
            <h3>Pending</h3>
            <h2>${pending}</h2>
        </div>

        <div class="stat-card">
            <h3>Approved</h3>
            <h2>${approved}</h2>
        </div>

        <div class="stat-card">
            <h3>Rejected</h3>
            <h2>${rejected}</h2>
        </div>

    `;

    const recent = [...leaves].reverse().slice(0, 10);

    getElement("recentTable").innerHTML = recent.length

        ? recent.map(l => `

            <tr>

                <td>${escapeHTML(l.employeeName)}</td>
                <td>${escapeHTML(l.employeeId)}</td>
                <td>${escapeHTML(l.employeeEmail)}</td>
                <td>${escapeHTML(l.employeePost)}</td>
                <td>${escapeHTML(l.employeeSite)}</td>
                <td>${escapeHTML(l.leaveType)}</td>

                <td>
                    ${escapeHTML(l.startDate)}
                    to
                    ${escapeHTML(l.endDate)}
                </td>

                <td>${l.days}</td>

                <td>
                    <span class="status ${l.status.toLowerCase()}">
                        ${escapeHTML(l.status)}
                    </span>
                </td>

            </tr>

        `).join("")

        : `<tr><td colspan="9">No leave requests found.</td></tr>`;

}

// =========================================================
// 15. PREFILL EMPLOYEE INFORMATION
// =========================================================

function prefillEmployeeDetails() {

    getElement("employeeName").value = currentUser.name;

    getElement("employeeId").value = currentUser.id;

    getElement("employeeEmail").value = currentUser.email;

    getElement("employeePost").value = currentUser.post;

    getElement("employeeSite").value = currentUser.site;

}

// =========================================================
// 16. APPLY FOR LEAVE
// =========================================================

getElement("leaveForm").addEventListener("submit", function(e) {

    e.preventDefault();

    const startDate = getElement("startDate").value;

    const endDate = getElement("endDate").value;

    if (endDate < startDate) {

        showMessage("End date cannot be earlier than start date!");
        return;
    }

    const start = new Date(startDate + "T00:00:00");

    const end = new Date(endDate + "T00:00:00");

    const days = Math.round(
        (end - start) / (1000 * 60 * 60 * 24)
    ) + 1;

    const leaves = getLeaves();

    // Prevent overlapping pending/approved leave
    const overlap = leaves.some(l =>

        l.employeeEmail === currentUser.email &&

        l.status !== "Rejected" &&

        startDate <= l.endDate &&

        endDate >= l.startDate

    );

    if (overlap) {

        showMessage("You already have a pending or approved leave for these dates.");
        return;
    }

    const newLeave = {

        id: "LV" + Date.now(),

        employeeName: getElement("employeeName").value.trim(),

        employeeId: getElement("employeeId").value.trim(),

        employeeEmail: getElement("employeeEmail").value.trim(),

        employeePost: getElement("employeePost").value.trim(),

        employeeSite: getElement("employeeSite").value.trim(),

        leaveType: getElement("leaveType").value,

        startDate: startDate,

        endDate: endDate,

        days: days,

        reason: getElement("leaveReason").value.trim(),

        status: "Pending",

        appliedAt: new Date().toISOString(),

        reviewedBy: ""

    };

    leaves.push(newLeave);

    saveLeaves(leaves);

    getElement("leaveForm").reset();

    showMessage("Leave Request Submitted Successfully!");

    showPage("dashboard");

});

// =========================================================
// 17. EMPLOYEE LEAVE HISTORY
// =========================================================

function renderHistory() {

    const leaves = getLeaves().filter(
        l => l.employeeEmail === currentUser.email
    );

    getElement("historyTable").innerHTML = leaves.length

        ? [...leaves].reverse().map(l => `

            <tr>

                <td>${escapeHTML(l.employeeName)}</td>
                <td>${escapeHTML(l.employeeId)}</td>
                <td>${escapeHTML(l.employeeEmail)}</td>
                <td>${escapeHTML(l.employeePost)}</td>
                <td>${escapeHTML(l.employeeSite)}</td>
                <td>${escapeHTML(l.leaveType)}</td>
                <td>${escapeHTML(l.startDate)}</td>
                <td>${escapeHTML(l.endDate)}</td>
                <td>${l.days}</td>
                <td>${escapeHTML(l.reason)}</td>

                <td>
                    <span class="status ${l.status.toLowerCase()}">
                        ${escapeHTML(l.status)}
                    </span>
                </td>

            </tr>

        `).join("")

        : `<tr><td colspan="11">No Leave History Found.</td></tr>`;

}

// =========================================================
// 18. ADMIN / MANAGER LEAVE REQUESTS
// =========================================================

function renderRequests() {

    const leaves = [...getLeaves()].reverse();

    getElement("requestsTable").innerHTML = leaves.length

        ? leaves.map(l => `

            <tr>

                <td>${escapeHTML(l.employeeName)}</td>
                <td>${escapeHTML(l.employeeId)}</td>
                <td>${escapeHTML(l.employeeEmail)}</td>
                <td>${escapeHTML(l.employeeSite)}</td>
                <td>${escapeHTML(l.leaveType)}</td>

                <td>
                    ${escapeHTML(l.startDate)}
                    to
                    ${escapeHTML(l.endDate)}
                </td>

                <td>${l.days}</td>

                <td>${escapeHTML(l.reason)}</td>

                <td>
                    <span class="status ${l.status.toLowerCase()}">
                        ${escapeHTML(l.status)}
                    </span>
                </td>

                <td>

                    ${l.status === "Pending" ? `

                        <button type="button"
                            onclick="updateLeaveStatus('${l.id}', 'Approved')">
                            Approve
                        </button>

                        <button type="button"
                            onclick="updateLeaveStatus('${l.id}', 'Rejected')">
                            Reject
                        </button>

                    ` : escapeHTML(l.reviewedBy || "Reviewed")}

                </td>

            </tr>

        `).join("")

        : `<tr><td colspan="10">No Leave Requests Found.</td></tr>`;

}

// =========================================================
// 19. APPROVE / REJECT LEAVE
// =========================================================

function updateLeaveStatus(leaveId, status) {

    if (!["admin", "manager"].includes(currentUser.role)) {

        showMessage("Access Denied!");
        return;
    }

    if (!confirm("Are you sure you want to " + status + " this leave?")) {
        return;
    }

    const leaves = getLeaves();

    const leave = leaves.find(
        l => l.id === leaveId
    );

    if (!leave || leave.status !== "Pending") {

        showMessage("Leave request is no longer pending.");
        return;
    }

    leave.status = status;

    leave.reviewedBy = currentUser.name;

    leave.reviewedAt = new Date().toISOString();

    saveLeaves(leaves);

    showMessage("Leave " + status + " Successfully!");

    renderRequests();

}

// =========================================================
// 20. EMPLOYEE MANAGEMENT
// =========================================================

function renderEmployees() {

    const employees = getUsers().filter(
        u => u.role === "employee"
    );

    getElement("employeesTable").innerHTML = employees.length

        ? employees.map(u => `

            <tr>

                <td>${escapeHTML(u.id)}</td>

                <td>${escapeHTML(u.name)}</td>

                <td>${escapeHTML(u.email)}</td>

                <td>${escapeHTML(u.post)}</td>

                <td>${escapeHTML(u.site)}</td>

                <td>${escapeHTML(u.contact)}</td>

            </tr>

        `).join("")

        : `<tr><td colspan="6">No Employees Found.</td></tr>`;

}

// =========================================================
// 21. MANAGER MANAGEMENT
// =========================================================

function renderManagers() {

    const managers = getUsers().filter(
        u => u.role === "manager"
    );

    getElement("managersTable").innerHTML = managers.length

        ? managers.map(u => `

            <tr>

                <td>${escapeHTML(u.id)}</td>

                <td>${escapeHTML(u.name)}</td>

                <td>${escapeHTML(u.email)}</td>

                <td>${escapeHTML(u.site)}</td>

                <td>${escapeHTML(u.contact)}</td>

            </tr>

        `).join("")

        : `<tr><td colspan="5">No Managers Found.</td></tr>`;

}

// =========================================================
// 22. CREATE MANAGER ACCOUNT
// =========================================================

getElement("managerForm").addEventListener("submit", function(e) {

    e.preventDefault();

    if (currentUser.role !== "admin") {

        showMessage("Only Admin Can Create Manager Accounts!");
        return;
    }

    const name = getElement("managerName").value.trim();

    const id = getElement("managerId").value.trim();

    const site = getElement("managerSite").value.trim();

    const contact = getElement("managerContact").value.trim();

    const email = getElement("managerEmail")
        .value.trim().toLowerCase();

    const password = getElement("managerPassword").value;

    const users = getUsers();

    if (users.some(u => u.email.toLowerCase() === email)) {

        showMessage("Email Already Exists!");
        return;
    }

    if (users.some(u => u.id.toLowerCase() === id.toLowerCase())) {

        showMessage("Manager ID Already Exists!");
        return;
    }

    if (!/^[0-9]{10,15}$/.test(contact)) {

        showMessage("Enter a valid contact number.");
        return;
    }

    if (password.length < 6) {

        showMessage("Password must contain at least 6 characters.");
        return;
    }

    const newManager = {

        id: id,

        name: name,

        site: site,

        contact: contact,

        email: email,

        password: password,

        post: "Manager",

        role: "manager"

    };

    users.push(newManager);

    saveUsers(users);

    getElement("managerForm").reset();

    showMessage("Manager Account Created Successfully!");

    renderManagers();

});

// =========================================================
// 23. COMPANY LEAVE REPORTS
// =========================================================

function renderReports() {

    const leaves = getLeaves();

    const total = leaves.length;

    const approved = leaves.filter(
        l => l.status === "Approved"
    );

    const pending = leaves.filter(
        l => l.status === "Pending"
    );

    const rejected = leaves.filter(
        l => l.status === "Rejected"
    );

    const totalDays = approved.reduce(
        (sum, l) => sum + Number(l.days),
        0
    );

    getElement("reportContent").innerHTML = `

        <div class="report-grid">

            <div class="stat-card">
                <h3>Total Requests</h3>
                <h2>${total}</h2>
            </div>

            <div class="stat-card">
                <h3>Approved Requests</h3>
                <h2>${approved.length}</h2>
            </div>

            <div class="stat-card">
                <h3>Pending Requests</h3>
                <h2>${pending.length}</h2>
            </div>

            <div class="stat-card">
                <h3>Rejected Requests</h3>
                <h2>${rejected.length}</h2>
            </div>

            <div class="stat-card">
                <h3>Total Approved Leave Days</h3>
                <h2>${totalDays}</h2>
            </div>

        </div>

    `;

}

// =========================================================
// 24. DOWNLOAD CSV REPORT
// =========================================================

getElement("downloadReport").addEventListener("click", function() {

    if (!["admin", "manager"].includes(currentUser.role)) {

        showMessage("Access Denied!");
        return;
    }

    const leaves = getLeaves();

    if (leaves.length === 0) {

        showMessage("No Leave Data Available!");
        return;
    }

    const headers = [

        "Employee Name",
        "Employee ID",
        "Employee Email",
        "Employee Post",
        "Employee Site Location",
        "Leave Type",
        "Start Date",
        "End Date",
        "Days",
        "Reason",
        "Status",
        "Reviewed By"

    ];

    const rows = leaves.map(l => [

        l.employeeName,
        l.employeeId,
        l.employeeEmail,
        l.employeePost,
        l.employeeSite,
        l.leaveType,
        l.startDate,
        l.endDate,
        l.days,
        l.reason,
        l.status,
        l.reviewedBy

    ]);

    const csv = [headers, ...rows].map(row =>

        row.map(value =>

            `"${String(value ?? "").replace(/"/g, '""')}"`

        ).join(",")

    ).join("\n");

    const blob = new Blob(

        ["\uFEFF" + csv],

        { type: "text/csv;charset=utf-8;" }

    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = "Janakinfra_Leave_Report.csv";

    document.body.appendChild(link);

    link.click();

    link.remove();

    URL.revokeObjectURL(url);

});

// =========================================================
// 25. USER PROFILE
// =========================================================

function renderProfile() {

    getElement("profileContent").innerHTML = `

        <div class="profile-details">

            <h3>${escapeHTML(currentUser.name)}</h3>

            <p>
                <strong>ID:</strong>
                ${escapeHTML(currentUser.id)}
            </p>

            <p>
                <strong>Email:</strong>
                ${escapeHTML(currentUser.email)}
            </p>

            <p>
                <strong>Role:</strong>
                ${escapeHTML(currentUser.role)}
            </p>

            <p>
                <strong>Post:</strong>
                ${escapeHTML(currentUser.post)}
            </p>

            <p>
                <strong>Site Location:</strong>
                ${escapeHTML(currentUser.site)}
            </p>

            <p>
                <strong>Contact Number:</strong>
                ${escapeHTML(currentUser.contact)}
            </p>

        </div>

    `;

}

// =========================================================
// 26. LOGOUT
// =========================================================

getElement("logoutBtn").addEventListener("click", function() {

    const confirmLogout = confirm(
        "Are you sure you want to logout?"
    );

    if (!confirmLogout) return;

    localStorage.removeItem(SESSION_KEY);

    currentUser = null;

    showLogin();

});

// =========================================================
// 27. START APPLICATION
// =========================================================

initializePortal();
