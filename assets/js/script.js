$(document).ready(function () {

    $('#menu').click(function () {
        $(this).toggleClass('fa-times');
        $('.navbar').toggleClass('nav-toggle');
    });

    $(window).on('scroll load', function () {
        $('#menu').removeClass('fa-times');
        $('.navbar').removeClass('nav-toggle');

        if (window.scrollY > 60) {
            document.querySelector('#scroll-top').classList.add('active');
        } else {
            document.querySelector('#scroll-top').classList.remove('active');
        }

        // scroll spy
        $('section').each(function () {
            let height = $(this).height();
            let offset = $(this).offset().top - 200;
            let top = $(window).scrollTop();
            let id = $(this).attr('id');

            if (top > offset && top < offset + height) {
                $('.navbar ul li a').removeClass('active');
                $('.navbar').find(`[href="#${id}"]`).addClass('active');
            }
        });
    });

    // smooth scrolling
    $('a[href*="#"]').on('click', function (e) {
        e.preventDefault();
        $('html, body').animate({
            scrollTop: $($(this).attr('href')).offset().top,
        }, 500, 'linear')
    });

    // <!-- emailjs to mail contact form data -->
    $("#contact-form").submit(function (event) {
        emailjs.init("user_TTDmetQLYgWCLzHTDgqxm");

        emailjs.sendForm('contact_service', 'template_contact', '#contact-form')
            .then(function (response) {
                console.log('SUCCESS!', response.status, response.text);
                document.getElementById("contact-form").reset();
                alert("Form Submitted Successfully");
            }, function (error) {
                console.log('FAILED...', error);
                alert("Form Submission Failed! Try Again");
            });
        event.preventDefault();
    });
    // <!-- emailjs to mail contact form data -->

});

document.addEventListener('visibilitychange',
    function () {
        if (document.visibilityState === "visible") {
            document.title = "Portfolio | Vicky Singh";
            $("#favicon").attr("href", "vicky.png");
        }
        else {
            document.title = "Come Back To Portfolio";
            $("#favicon").attr("href", "vicky.png");
        }
    });


// <!-- typed js effect starts -->
if (typeof Typed !== "undefined") {
    var typed = new Typed(".typing-text", {
        strings: ["frontend development", "backend development", "web designing", "app development", "web development", "AI development", "automation developmen"],
        loop: true,
        typeSpeed: 50,
        backSpeed: 25,
        backDelay: 500,
    });
}
// <!-- typed js effect ends -->

async function fetchData(type = "skills") {
    let response
    type === "skills" ?
        response = await fetch("skills.json")
        :
        response = await fetch("./projects/projects.json")
    const data = await response.json();
    return data;
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function safeUrl(url, fallback = "#") {
    try {
        const parsed = new URL(String(url), window.location.origin);
        return (parsed.protocol === "http:" || parsed.protocol === "https:") ? parsed.href : fallback;
    } catch (_) {
        return fallback;
    }
}

function showSkills(skills) {
    let skillsContainer = document.getElementById("skillsContainer");
    let skillHTML = "";
    skills.forEach(skill => {
        const name = escapeHtml(skill.name || "");
        const icon = safeUrl(skill.icon, "");
        skillHTML += `
        <div class="bar">
              <div class="info">
                <img src="${icon}" alt="${name} icon" loading="lazy" />
                <span>${name}</span>
              </div>
            </div>`
    });
    skillsContainer.innerHTML = skillHTML;
}

function buildProjectCard(project) {
    const name = escapeHtml(project.name || "");
    const desc = escapeHtml(project.desc || "");
    const image = encodeURIComponent(String(project.image || ""));
    const viewUrl = safeUrl(project.links && project.links.view);
    const rawCode = project.links && project.links.code ? String(project.links.code).trim() : "";
    const codeBtn = rawCode
        ? `<a href="${safeUrl(rawCode)}" class="btn" target="_blank" rel="noopener noreferrer">Code <i class="fas fa-code"></i></a>`
        : `<button type="button" class="btn code-contact-btn" data-project="${name}">Code <i class="fas fa-code"></i></button>`;
    return `
        <div class="box">
      <img draggable="false" src="/assets/images/projects/${image}.png" alt="${name} screenshot" loading="lazy" />
      <div class="content">
        <div class="tag">
        <h3>${name}</h3>
        </div>
        <div class="desc">
          <p>${desc}</p>
          <div class="btns">
            <a href="${viewUrl}" class="btn" target="_blank" rel="noopener noreferrer"><i class="fas fa-eye"></i> View</a>
            ${codeBtn}
          </div>
        </div>
      </div>
    </div>`;
}

function setupCodeModal() {
    const modal = document.getElementById("code-access-modal");
    const projectLabel = document.getElementById("code-modal-project");
    const closeBtn = document.getElementById("code-modal-close");
    const projectsContainer = document.querySelector("#work .box-container");
    if (!modal || !projectsContainer) return;

    function closeModal() {
        modal.classList.remove("active");
        modal.setAttribute("aria-hidden", "true");
    }

    projectsContainer.addEventListener("click", function (e) {
        const btn = e.target.closest(".code-contact-btn");
        if (!btn) return;
        if (projectLabel) {
            projectLabel.textContent = btn.getAttribute("data-project") || "";
        }
        modal.classList.add("active");
        modal.setAttribute("aria-hidden", "false");
    });

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", function (e) {
        if (e.target === modal) closeModal();
    });
    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && modal.classList.contains("active")) {
            closeModal();
        }
    });
}

function renderProjects(projects) {
    let projectsContainer = document.querySelector("#work .box-container");
    projectsContainer.innerHTML = projects.map(buildProjectCard).join("");

    initTilt();

    if (typeof ScrollReveal !== "undefined") {
        ScrollReveal({
            origin: 'top',
            distance: '80px',
            duration: 1000,
            reset: true
        }).reveal('.work .box', { interval: 200 });
    }
}

function showProjects(projects) {
    const filteredProjects = projects.filter(project => project.category != "android");
    const featuredLimit = 6;
    let isExpanded = false;

    setupCodeModal();
    renderProjects(filteredProjects.slice(0, featuredLimit));

    const viewMoreBtn = document.getElementById("view-more-btn");
    const viewAllWrapper = document.querySelector("#work .viewall");
    if (!viewMoreBtn || !viewAllWrapper) return;

    if (filteredProjects.length <= featuredLimit) {
        viewAllWrapper.style.display = "none";
        return;
    }

    viewMoreBtn.addEventListener("click", function () {
        isExpanded = !isExpanded;
        renderProjects(isExpanded ? filteredProjects : filteredProjects.slice(0, featuredLimit));
        viewMoreBtn.innerHTML = isExpanded
            ? '<span>Show Less</span> <i class="fas fa-arrow-up"></i>'
            : '<span>View All</span> <i class="fas fa-arrow-right"></i>';
    });
}

let portfolioSkills = [];
let portfolioProjects = [];
window.__portfolioData = { skills: portfolioSkills, projects: portfolioProjects };

fetchData().then(data => {
    portfolioSkills = data;
    window.__portfolioData.skills = data;
    showSkills(data);
});

fetchData("projects").then(data => {
    portfolioProjects = data;
    window.__portfolioData.projects = data;
    showProjects(data);
});

function initTilt() {
    if (typeof VanillaTilt !== "undefined") {
        VanillaTilt.init(document.querySelectorAll(".tilt"), {
            max: 15,
        });
    }
}

initTilt();


// pre loader start
// function loader() {
//     document.querySelector('.loader-container').classList.add('fade-out');
// }
// function fadeOut() {
//     setInterval(loader, 500);
// }
// window.onload = fadeOut;
// pre loader end

// disable developer mode
document.onkeydown = function (e) {
    if (e.keyCode == 123) {
        return false;
    }
    if (e.ctrlKey && e.shiftKey && e.keyCode == 'I'.charCodeAt(0)) {
        return false;
    }
    if (e.ctrlKey && e.shiftKey && e.keyCode == 'C'.charCodeAt(0)) {
        return false;
    }
    if (e.ctrlKey && e.shiftKey && e.keyCode == 'J'.charCodeAt(0)) {
        return false;
    }
    if (e.ctrlKey && e.keyCode == 'U'.charCodeAt(0)) {
        return false;
    }
}

/* ===== SCROLL REVEAL ANIMATION ===== */
if (typeof ScrollReveal !== "undefined") {
    const srtop = ScrollReveal({
        origin: 'top',
        distance: '80px',
        duration: 1000,
        reset: true
    });

    /* SCROLL HOME */
    srtop.reveal('.home .content h3', { delay: 200 });
    srtop.reveal('.home .content p', { delay: 200 });
    srtop.reveal('.home .content .btn', { delay: 200 });

    srtop.reveal('.home .image', { delay: 400 });
    srtop.reveal('.home .linkedin', { interval: 600 });
    srtop.reveal('.home .github', { interval: 800 });
    srtop.reveal('.home .twitter', { interval: 1000 });
    srtop.reveal('.home .telegram', { interval: 600 });
    srtop.reveal('.home .instagram', { interval: 600 });
    srtop.reveal('.home .dev', { interval: 600 });

    /* SCROLL ABOUT */
    srtop.reveal('.about .content h3', { delay: 200 });
    srtop.reveal('.about .content .tag', { delay: 200 });
    srtop.reveal('.about .content p', { delay: 200 });
    srtop.reveal('.about .content .box-container', { delay: 200 });
    srtop.reveal('.about .content .resumebtn', { delay: 200 });


    /* SCROLL SKILLS */
    srtop.reveal('.skills .container', { interval: 200 });
    srtop.reveal('.skills .container .bar', { delay: 400 });

    /* SCROLL EDUCATION */
    srtop.reveal('.education .box', { interval: 200 });

    /* SCROLL PROJECTS */
    srtop.reveal('.work .box', { interval: 200 });

    /* SCROLL EXPERIENCE */
    srtop.reveal('.experience .timeline', { delay: 400 });
    srtop.reveal('.experience .timeline .container', { interval: 400 });

    /* SCROLL CONTACT */
    srtop.reveal('.contact .container', { delay: 400 });
    srtop.reveal('.contact .container .form-group', { delay: 400 });
}