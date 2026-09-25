/*
 * Лендинг «Добрый дом»: каталог, квиз-подбор, отзывы, форма заявки.
 * Данные — window.PETS / window.REVIEWS (pets.js), настройки — window.LANDING_CONFIG (config.js).
 */
(function () {
  "use strict"

  var CONFIG = window.LANDING_CONFIG || {}
  var PETS = window.PETS || []
  var REVIEWS = window.REVIEWS || []
  var STORAGE_KEY = "dobryi-dom-leads"

  var $ = function (sel, root) { return (root || document).querySelector(sel) }
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)) }
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches

  /* ---------- Утилиты ---------- */

  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100
    if (m10 === 1 && m100 !== 11) return one
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
    return many
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    })
  }

  function photoUrl(pet, w, h) {
    var f = pet.focus || [0.5, 0.5, 1]
    return "https://images.unsplash.com/photo-" + pet.photo +
      "?crop=focalpoint&fp-x=" + f[0] + "&fp-y=" + f[1] + "&fp-z=" + f[2] +
      "&w=" + w + "&h=" + h + "&fit=crop&auto=format&q=75"
  }

  function ageText(born, now) {
    now = now || new Date()
    var parts = born.split("-")
    var months = (now.getFullYear() - Number(parts[0])) * 12 + (now.getMonth() + 1 - Number(parts[1]))
    if (months < 1) months = 1
    if (months < 12) return months + " " + plural(months, "месяц", "месяца", "месяцев")
    var years = Math.floor(months / 12)
    return years + " " + plural(years, "год", "года", "лет")
  }

  function isNew(pet, now) {
    return !!pet.newUntil && (now || new Date()) <= new Date(pet.newUntil + "T23:59:59")
  }

  function speciesText(pet) {
    if (pet.species === "cat") return pet.sex === "female" ? "Кошка" : "Кот"
    return pet.sex === "female" ? "Собака" : "Пёс"
  }

  function icon(id) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#' + id + '"/></svg>'
  }

  function track(event, data) {
    window.dataLayer = window.dataLayer || []
    window.dataLayer.push(Object.assign({ event: event }, data || {}))
  }

  var toastTimer
  function toast(text) {
    var el = $("#toast")
    el.textContent = text
    el.classList.add("is-visible")
    clearTimeout(toastTimer)
    toastTimer = setTimeout(function () { el.classList.remove("is-visible") }, 3000)
  }

  function onBrokenImage(img) {
    img.addEventListener("error", function () {
      img.style.visibility = "hidden"
      if (img.parentElement) img.parentElement.classList.add("is-broken")
    }, { once: true })
  }

  /* ---------- Настройки: контакты и цифры ---------- */

  function applyConfig() {
    var tel = CONFIG.phone ? "tel:" + CONFIG.phone.replace(/[^\d+]/g, "") : null
    $$("[data-config]").forEach(function (el) {
      var key = el.getAttribute("data-config")
      if (key === "phone" && CONFIG.phone) { el.textContent = CONFIG.phone; if (el.tagName === "A") el.href = tel }
      if (key === "phone-btn" && tel) el.href = tel
      if (key === "email" && CONFIG.email) { el.textContent = CONFIG.email; el.href = "mailto:" + CONFIG.email }
      if (key === "address" && CONFIG.address) el.textContent = CONFIG.address
      if (key === "hours" && CONFIG.hours) el.textContent = CONFIG.hours
    })
    $$("[data-config-href]").forEach(function (el) {
      var v = CONFIG[el.getAttribute("data-config-href")]
      if (v) el.href = v
    })
    var stats = CONFIG.stats || {}
    $$("[data-count]").forEach(function (el) {
      var v = stats[el.getAttribute("data-count")]
      if (typeof v === "number") el.textContent = v
    })
    $("#year").textContent = new Date().getFullYear()
  }

  function countUp() {
    var items = $$("[data-count]")
    if (reduceMotion || !("IntersectionObserver" in window)) return
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return
        io.unobserve(entry.target)
        var el = entry.target
        var target = Number(el.textContent) || 0
        var start = performance.now()
        var dur = 1200
        ;(function frame(t) {
          var p = Math.min(1, (t - start) / dur)
          el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)))
          if (p < 1) requestAnimationFrame(frame)
        })(start)
      })
    }, { threshold: 0.6 })
    items.forEach(function (el) { io.observe(el) })
  }

  /* ---------- Шапка и меню ---------- */

  function initHeader() {
    var header = $("#header")
    var burger = $(".burger")
    var nav = $("#nav")

    function onScroll() { header.classList.toggle("is-scrolled", window.scrollY > 8) }
    window.addEventListener("scroll", onScroll, { passive: true })
    onScroll()

    function setOpen(open) {
      burger.setAttribute("aria-expanded", String(open))
      burger.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню")
      nav.classList.toggle("is-open", open)
    }
    burger.addEventListener("click", function () { setOpen(burger.getAttribute("aria-expanded") !== "true") })
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) setOpen(false) })
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("is-open")) { setOpen(false); burger.focus() }
    })
    window.matchMedia("(min-width: 1024px)").addEventListener("change", function () { setOpen(false) })
  }

  /* ---------- Каталог ---------- */

  var petsState = { filter: "all", shown: 0 }

  function pageSize() { return window.innerWidth >= 1024 ? 8 : 4 }

  function petCard(pet) {
    var li = document.createElement("li")
    li.className = "pet"
    li.innerHTML =
      '<div class="pet__photo">' +
        '<img src="' + escapeHtml(photoUrl(pet, 480, 360)) + '" srcset="' + escapeHtml(photoUrl(pet, 480, 360) + " 1x, " + photoUrl(pet, 960, 720) + " 2x") + '" alt="' +
          escapeHtml(speciesText(pet) + " " + pet.name) + '" width="480" height="360" loading="lazy">' +
        (isNew(pet) ? '<span class="badge-new">Новенький</span>' : "") +
      "</div>" +
      '<div class="pet__body">' +
        '<h3 class="pet__name"><button type="button" class="pet__open" data-pet="' + escapeHtml(pet.id) + '">' + escapeHtml(pet.name) + "</button></h3>" +
        '<p class="pet__meta">' + speciesText(pet) + " · " + ageText(pet.born) + " · " + escapeHtml(pet.breed) + "</p>" +
        '<ul class="tags">' + pet.traits.slice(0, 3).map(function (t) { return "<li>" + escapeHtml(t) + "</li>" }).join("") + "</ul>" +
        '<p class="pet__cta" aria-hidden="true">Узнать историю ' + icon("arrow") + "</p>" +
      "</div>"
    onBrokenImage($("img", li))
    return li
  }

  function filteredPets() {
    return PETS.filter(function (p) { return petsState.filter === "all" || p.species === petsState.filter })
  }

  function renderPets(reset) {
    var list = $("#pets-list")
    var items = filteredPets()
    if (reset) { list.innerHTML = ""; petsState.shown = 0 }
    var next = items.slice(petsState.shown, petsState.shown + pageSize())
    next.forEach(function (p) { list.appendChild(petCard(p)) })
    petsState.shown += next.length
    $("#pets-more").hidden = petsState.shown >= items.length
  }

  function initPets() {
    renderPets(true)
    $$(".segmented__btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        $$(".segmented__btn").forEach(function (b) { b.setAttribute("aria-pressed", String(b === btn)) })
        petsState.filter = btn.getAttribute("data-filter")
        renderPets(true)
        track("pets_filter", { filter: petsState.filter })
      })
    })
    $("#pets-more").addEventListener("click", function () {
      var before = petsState.shown
      renderPets(false)
      var first = $$("#pets-list .pet__open")[before]
      if (first) first.focus()
    })
    $("#pets-list").addEventListener("click", function (e) {
      var card = e.target.closest(".pet")
      if (!card) return
      openModal($(".pet__open", card).getAttribute("data-pet"), $(".pet__open", card))
    })
  }

  /* ---------- Модалка питомца ---------- */

  var modalPetId = null
  var modalOpener = null

  function fact(value, yes, no, unknown) {
    var cls = value === "yes" ? "yes" : value === "no" ? "no" : "unknown"
    var text = value === "yes" ? yes : value === "no" ? no : unknown
    var ic = value === "yes" ? "check" : value === "no" ? "cross" : "search"
    return '<li class="' + cls + '">' + icon(ic) + escapeHtml(text) + "</li>"
  }

  function openModal(id, opener) {
    var pet = PETS.find(function (p) { return p.id === id })
    if (!pet) return
    var modal = $("#pet-modal")
    modalPetId = id
    modalOpener = opener || document.activeElement
    var img = $("#modal-img")
    img.style.visibility = ""
    img.parentElement.classList.remove("is-broken")
    img.src = photoUrl(pet, 640, 640)
    img.srcset = photoUrl(pet, 640, 640) + " 1x, " + photoUrl(pet, 1280, 1280) + " 2x"
    img.alt = speciesText(pet) + " " + pet.name
    $("#modal-title").textContent = pet.name
    $("#modal-meta").textContent = [speciesText(pet), ageText(pet.born), pet.breed, pet.weight + " кг"].join(" · ")
    $("#modal-traits").innerHTML = pet.traits.map(function (t) { return "<li>" + escapeHtml(t) + "</li>" }).join("")
    $("#modal-story").textContent = pet.story
    var sterilizedText = pet.sterilized === false ? "Стерилизация — по возрасту" : (pet.sex === "female" ? "Стерилизована" : "Кастрирован")
    $("#modal-facts").innerHTML =
      fact("yes", "Привит" + (pet.sex === "female" ? "а" : "") + ", чипирован" + (pet.sex === "female" ? "а" : "")) +
      fact(pet.sterilized === false ? "unknown" : "yes", sterilizedText, "", sterilizedText) +
      fact(pet.kids, "Ладит с детьми", "Лучше без детей", "С детьми — не проверяли") +
      fact(pet.cats, "Ладит с кошками", "Не ладит с кошками", "С кошками — не проверяли") +
      fact(pet.dogs, "Ладит с собаками", "Не ладит с собаками", "С собаками — не проверяли")
    $("#modal-care").textContent = "Уход: " + pet.care
    $("#modal-cta").textContent = "Хочу познакомиться с " + (pet.sex === "female" ? "ней" : "ним")
    if (typeof modal.showModal === "function") modal.showModal()
    else modal.setAttribute("open", "")
    document.body.style.overflow = "hidden"
    track("pet_open", { pet: id })
  }

  function closeModal() {
    var modal = $("#pet-modal")
    if (modal.open) modal.close ? modal.close() : modal.removeAttribute("open")
  }

  function initModal() {
    var modal = $("#pet-modal")
    onBrokenImage($("#modal-img"))
    $("#modal-close").addEventListener("click", closeModal)
    modal.addEventListener("click", function (e) { if (e.target === modal) closeModal() })
    modal.addEventListener("close", function () {
      document.body.style.overflow = ""
      if (modalOpener && document.contains(modalOpener)) modalOpener.focus()
    })
    $("#modal-cta").addEventListener("click", function () {
      var id = modalPetId
      modalOpener = null
      closeModal()
      choosePet(id, true)
    })
  }

  /* ---------- Квиз ---------- */

  function scorePet(pet, a) {
    if (a.species !== "any" && pet.species !== a.species) return null
    var score = 50
    var why = []
    if (a.family === "kids") {
      if (pet.kids === "no") return null
      if (pet.kids === "yes") { score += 20; why.push("ладит с детьми") }
    } else if (a.family === "cat") {
      if (pet.cats === "no") return null
      if (pet.cats === "yes") { score += 20; why.push("дружит с кошками") }
    } else if (a.family === "dog") {
      if (pet.dogs === "no") return null
      if (pet.dogs === "yes") { score += 20; why.push("дружит с собаками") }
    } else {
      score += 10
      if (pet.kids === "no") { score += 10; why.push("любит тишину взрослого дома") }
    }
    if (pet.energy === a.energy) {
      score += 20
      why.push(a.energy === "calm" ? "спокойный характер, как у вас" : "любит движение, как и вы")
    }
    if (pet.species === "dog") {
      if (a.housing === "house") { score += 10; why.push("будет где побегать") }
      else if (pet.size === "large" && pet.energy === "active") score -= 10
      else { score += 5; why.push("подходит для квартиры") }
    } else {
      score += 10
      if (!why.length) why.push("отлично чувствует себя в квартире")
    }
    return { pet: pet, score: Math.max(55, Math.min(98, score)), why: why }
  }

  function initQuiz() {
    var form = $("#quiz-form")
    var steps = $$(".quiz__step", form)
    var total = steps.length
    var current = 1
    var back = $("#quiz-back")
    var restart = $("#quiz-restart")
    var result = $("#quiz-result")

    function show(step) {
      current = step
      steps.forEach(function (s) { s.hidden = Number(s.getAttribute("data-step")) !== step })
      result.hidden = true
      back.hidden = step === 1
      restart.hidden = true
      $("#quiz-bar").style.width = (step / total) * 100 + "%"
      $("#quiz-step-label").textContent = "Вопрос " + step + " из " + total
      $("#quiz-step-label").hidden = false
    }

    function answers() {
      var a = {}
      new FormData(form).forEach(function (v, k) { a[k] = v })
      return a
    }

    function showResult() {
      var a = answers()
      var list = PETS.map(function (p) { return scorePet(p, a) }).filter(Boolean)
        .sort(function (x, y) { return y.score - x.score }).slice(0, 3)
      steps.forEach(function (s) { s.hidden = true })
      $("#quiz-bar").style.width = "100%"
      $("#quiz-step-label").hidden = true
      var ul = $("#quiz-matches")
      if (!list.length) {
        ul.innerHTML = '<li class="matches__empty">Точного совпадения сейчас нет, но куратор подберёт питомца лично. Оставьте заявку — это бесплатно.</li>'
      } else {
        ul.innerHTML = list.map(function (m) {
          var p = m.pet
          return '<li class="match">' +
            '<img src="' + escapeHtml(photoUrl(p, 144, 144)) + '" alt="" width="72" height="72" loading="lazy">' +
            "<div>" +
              '<div class="match__top"><span class="match__name">' + escapeHtml(p.name) + '</span><span class="match__score">' + m.score + "% совпадение</span></div>" +
              '<p class="match__why">' + escapeHtml(speciesText(p) + ", " + ageText(p.born)) + (m.why.length ? " · " + escapeHtml(m.why.join(", ")) : "") + "</p>" +
            "</div>" +
            '<div class="match__actions">' +
              '<button type="button" class="btn btn--primary" data-choose="' + escapeHtml(p.id) + '">Познакомиться</button>' +
              '<button type="button" class="btn btn--ghost" data-open="' + escapeHtml(p.id) + '">Подробнее</button>' +
            "</div>" +
          "</li>"
        }).join("")
        $$("img", ul).forEach(onBrokenImage)
      }
      result.hidden = false
      back.hidden = true
      restart.hidden = false
      result.focus({ preventScroll: true })
      track("quiz_complete", a)
    }

    form.addEventListener("change", function (e) {
      if (e.target.type !== "radio") return
      if (current === 1) track("quiz_start")
      setTimeout(function () {
        if (current < total) {
          show(current + 1)
          var first = $('.quiz__step[data-step="' + current + '"] input', form)
          if (first) first.focus({ preventScroll: true })
        } else showResult()
      }, reduceMotion ? 0 : 220)
    })
    form.addEventListener("submit", function (e) { e.preventDefault() })
    back.addEventListener("click", function () { if (current > 1) show(current - 1) })
    restart.addEventListener("click", function () { form.reset(); show(1) })
    $("#quiz-matches").addEventListener("click", function (e) {
      var choose = e.target.closest("[data-choose]")
      var open = e.target.closest("[data-open]")
      if (choose) choosePet(choose.getAttribute("data-choose"), true)
      if (open) openModal(open.getAttribute("data-open"), open)
    })
    show(1)
  }

  /* ---------- Отзывы ---------- */

  function initReviews() {
    $("#reviews").innerHTML = REVIEWS.map(function (r) {
      var photo = { photo: r.photo, focus: r.focus }
      return '<figure class="review">' +
        '<div class="review__stars" role="img" aria-label="Оценка 5 из 5">★★★★★</div>' +
        "<blockquote><p>" + escapeHtml(r.text) + "</p></blockquote>" +
        "<figcaption>" +
          '<img src="' + escapeHtml(photoUrl(photo, 112, 112)) + '" alt="' + escapeHtml(r.pet) + ' дома" width="56" height="56" loading="lazy">' +
          '<div><div class="review__name">' + escapeHtml(r.name) + '</div><div class="review__pet">забрали ' + escapeHtml(r.pet) + "</div></div>" +
        "</figcaption>" +
      "</figure>"
    }).join("")
    $$("#reviews img").forEach(onBrokenImage)
  }

  /* ---------- Форма заявки ---------- */

  function formatPhone(value) {
    var d = value.replace(/\D/g, "")
    if (!d) return ""
    if (d[0] === "8") d = "7" + d.slice(1)
    else if (d[0] !== "7") d = "7" + d
    d = d.slice(0, 11)
    var out = "+7"
    if (d.length > 1) out += " (" + d.slice(1, 4)
    if (d.length >= 4) out += ")"
    if (d.length > 4) out += " " + d.slice(4, 7)
    if (d.length > 7) out += "-" + d.slice(7, 9)
    if (d.length > 9) out += "-" + d.slice(9, 11)
    return out
  }

  function phoneDigits(v) { return v.replace(/\D/g, "") }

  function choosePet(id, scroll) {
    var select = $("#f-pet")
    select.value = id || ""
    updatePetPreview()
    if (scroll) {
      $("#apply").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" })
      setTimeout(function () { $("#f-name").focus({ preventScroll: true }) }, reduceMotion ? 0 : 500)
    }
  }

  function updatePetPreview() {
    var id = $("#f-pet").value
    var pet = PETS.find(function (p) { return p.id === id })
    var box = $("#form-pet")
    if (!pet) { box.hidden = true; return }
    var img = $("#form-pet-img")
    img.src = photoUrl(pet, 128, 128)
    img.alt = ""
    $("#form-pet-name").textContent = pet.name + ", " + speciesText(pet).toLowerCase() + ", " + ageText(pet.born)
    box.hidden = false
  }

  var validators = {
    name: function (v) {
      v = v.trim()
      if (!v) return "Напишите, как к вам обращаться"
      if (v.length < 2) return "Имя слишком короткое"
      if (!/^[A-Za-zА-Яа-яЁё\s\-']+$/.test(v)) return "Только буквы, пробел и дефис"
      return ""
    },
    phone: function (v) {
      var d = phoneDigits(v)
      if (!d) return "Укажите телефон — по нему перезвонит куратор"
      if (d.length !== 11) return "Проверьте номер: нужно 10 цифр после +7"
      return ""
    },
    consent: function (_, el) { return el.checked ? "" : "Без согласия мы не сможем вам перезвонить" },
  }

  function validateField(el) {
    var fn = validators[el.name]
    if (!fn) return true
    var msg = fn(el.value, el)
    var err = $("#" + el.id + "-err")
    if (err) err.textContent = msg
    if (msg) el.setAttribute("aria-invalid", "true")
    else el.removeAttribute("aria-invalid")
    return !msg
  }

  function saveLocally(lead) {
    try {
      var all = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]")
      all.push(lead)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(all))
    } catch (e) { /* приватный режим — заявка всё равно покажется в консоли */ }
    console.info("[Добрый дом] демо-режим, заявка:", lead)
    return new Promise(function (resolve) { setTimeout(resolve, 700) })
  }

  function sendLead(lead) {
    if (!CONFIG.endpoint) return saveLocally(lead)
    var ctrl = "AbortController" in window ? new AbortController() : null
    var timer = ctrl && setTimeout(function () { ctrl.abort() }, 15000)
    return fetch(CONFIG.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(lead),
      signal: ctrl ? ctrl.signal : undefined,
    }).then(function (res) {
      clearTimeout(timer)
      if (!res.ok) throw new Error("HTTP " + res.status)
    })
  }

  function initForm() {
    var form = $("#lead-form")
    var select = $("#f-pet")
    var phone = $("#f-phone")
    var btn = $("#submit-btn")
    var status = $("#form-status")
    var submitting = false

    PETS.forEach(function (p) {
      var o = document.createElement("option")
      o.value = p.id
      o.textContent = p.name + " — " + speciesText(p).toLowerCase() + ", " + ageText(p.born)
      select.appendChild(o)
    })
    select.addEventListener("change", updatePetPreview)
    $("#form-pet-clear").addEventListener("click", function () { choosePet(""); select.focus() })

    phone.addEventListener("input", function () {
      var atEnd = phone.selectionStart === phone.value.length
      phone.value = formatPhone(phone.value)
      if (atEnd) phone.setSelectionRange(phone.value.length, phone.value.length)
      if (phone.hasAttribute("aria-invalid")) validateField(phone)
    })
    phone.addEventListener("focus", function () { if (!phone.value) phone.value = "+7 " })
    phone.addEventListener("blur", function () {
      if (phoneDigits(phone.value).length <= 1) phone.value = ""
      if (phone.value) validateField(phone)
    })

    ;["f-name", "f-consent"].forEach(function (id) {
      var el = $("#" + id)
      el.addEventListener("blur", function () { if (el.type !== "checkbox" && el.value) validateField(el) })
      el.addEventListener(el.type === "checkbox" ? "change" : "input", function () {
        if (el.hasAttribute("aria-invalid")) validateField(el)
      })
    })

    form.addEventListener("submit", function (e) {
      e.preventDefault()
      if (submitting) return
      status.textContent = ""
      var fields = [$("#f-name"), phone, $("#f-consent")]
      var firstBad = null
      fields.forEach(function (el) { if (!validateField(el) && !firstBad) firstBad = el })
      if (firstBad) { firstBad.focus(); track("lead_invalid"); return }

      var data = new FormData(form)
      if (data.get("website")) { showSuccess("DD-" + Date.now().toString(36).toUpperCase()); return } // бот

      var lead = {
        id: "DD-" + Date.now().toString(36).toUpperCase().slice(-6),
        name: String(data.get("name")).trim(),
        phone: "+" + phoneDigits(String(data.get("phone"))),
        pet: data.get("pet") || null,
        time: data.get("time"),
        comment: String(data.get("comment") || "").trim(),
        consent: true,
        source: "landing",
        utm: location.search.replace(/^\?/, ""),
        createdAt: new Date().toISOString(),
      }

      submitting = true
      btn.disabled = true
      btn.classList.add("is-loading")
      $(".btn__label", btn).textContent = "Отправляем…"
      sendLead(lead).then(function () {
        track("lead_submit", { pet: lead.pet })
        showSuccess(lead.id)
      }).catch(function () {
        status.textContent = "Не получилось отправить заявку. Проверьте интернет и попробуйте ещё раз — или позвоните нам: " + (CONFIG.phone || "")
        track("lead_error")
      }).then(function () {
        submitting = false
        btn.disabled = false
        btn.classList.remove("is-loading")
        $(".btn__label", btn).textContent = "Записаться на знакомство"
      })
    })

    function showSuccess(id) {
      $("#success-id").textContent = id
      form.hidden = true
      $("#success").hidden = false
      $("#success").focus()
    }

    $("#success-again").addEventListener("click", function () {
      form.reset()
      $$("[aria-invalid]", form).forEach(function (el) { el.removeAttribute("aria-invalid") })
      $$(".field__error", form).forEach(function (el) { el.textContent = "" })
      updatePetPreview()
      $("#success").hidden = true
      form.hidden = false
      $("#f-name").focus()
    })
  }

  /* ---------- Sticky CTA, копирование, прочее ---------- */

  function initSticky() {
    var bar = $("#sticky-cta")
    var link = $("a", bar)
    if (!("IntersectionObserver" in window)) return
    var heroVisible = true
    var formVisible = false
    function update() {
      var show = !heroVisible && !formVisible
      bar.classList.toggle("is-visible", show)
      bar.setAttribute("aria-hidden", String(!show))
      link.tabIndex = show ? 0 : -1
    }
    new IntersectionObserver(function (e) { heroVisible = e[0].isIntersecting; update() }).observe($("#hero-cta"))
    new IntersectionObserver(function (e) { formVisible = e[0].isIntersecting; update() }, { rootMargin: "0px 0px -20% 0px" }).observe($("#apply"))
  }

  function initMisc() {
    $("#copy-requisites").addEventListener("click", function () {
      var text = "АНО «Добрый дом», ИНН 7800000000, р/с 40703810000000000000, БИК 044525000. Назначение: «Пожертвование на уставную деятельность»"
      var done = function () { toast("Реквизиты скопированы 💛") }
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { toast(text) })
      else {
        var ta = document.createElement("textarea")
        ta.value = text
        ta.setAttribute("readonly", "")
        ta.style.position = "fixed"
        ta.style.opacity = "0"
        document.body.appendChild(ta)
        ta.select()
        try { document.execCommand("copy"); done() } catch (e) { toast(text) }
        ta.remove()
      }
    })

    $$("[data-scroll-contacts]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault()
        $(".contacts").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" })
      })
    })

    document.addEventListener("click", function (e) {
      var t = e.target.closest("[data-track]")
      if (t) track(t.getAttribute("data-track"))
    })

    if (!reduceMotion && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target) } })
      }, { rootMargin: "0px 0px -10% 0px" })
      $$(".section__head, .benefit, .step, .review, .help__card, .quiz, .faq, .apply").forEach(function (el) {
        if (el.getBoundingClientRect().top > window.innerHeight) { el.classList.add("reveal"); io.observe(el) }
      })
    }
  }

  function init() {
    applyConfig()
    countUp()
    initHeader()
    initPets()
    initModal()
    initQuiz()
    initReviews()
    initForm()
    initSticky()
    initMisc()
  }

  // Экспорт чистых функций для тестов
  window.__landing = { plural: plural, ageText: ageText, formatPhone: formatPhone, scorePet: scorePet, validators: validators }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init)
  else init()
})()
