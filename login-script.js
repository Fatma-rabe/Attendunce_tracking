const tabs = document.querySelectorAll('.tab-btn');
const forms = document.querySelectorAll('.auth-form');

tabs.forEach(tab => {
    tab.addEventListener('click', () => {
        tabs.forEach(t => t.classList.remove('active'));
        forms.forEach(f => f.classList.remove('active'));
        tab.classList.add('active');
        document.getElementById(tab.dataset.target).classList.add('active');
    });
});

const ADMIN_CODE = "OSOOL-ADMIN-2026";

document.getElementById('emp-form').addEventListener('submit', function(e) {
    e.preventDefault();
    const uid = document.getElementById('uid').value.trim();
    const errorMsg = document.getElementById('empErrorMsg');

    if (!uid) {
        errorMsg.textContent = "Please provide your Employee ID.";
        errorMsg.style.display = 'block';
        return;
    }

    // Role-Based Auth Simulation (Saving Session to LocalStorage)
    localStorage.setItem('user_id', uid);
    localStorage.setItem('role', 'employee');
    window.location.href = 'employee.html';
});

document.getElementById('mgr-form').addEventListener('submit', function(e) {
    e.preventDefault();
    const code = document.getElementById('admin_code').value.trim();
    const errorMsg = document.getElementById('mgrErrorMsg');

    if (code !== ADMIN_CODE) {
        errorMsg.textContent = "Invalid Manager Code. Access Denied.";
        errorMsg.style.display = 'block';
        return;
    }

    localStorage.setItem('user_id', 'Admin');
    localStorage.setItem('role', 'manager');
    window.location.href = 'manager.html';
});
