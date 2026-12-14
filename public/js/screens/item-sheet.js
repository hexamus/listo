// Feuilles d'un article (ou d'un élément) de l'écran « Liste », sorties de
// screens/list.js pour le rendre plus lisible (audit QUAL-03, 13 décembre
// 2026) ; rien ne change à l'écran :
// - feuille « Article » / « Élément » (openItemSheet, maquettes article-1
//   et 2, article-photo-1 à 4), avec le bloc de réservation d'un souhait ;
// - fiche à consulter d'une liste en lecture seule (openItemView) ;
// - choix d'un rayon ou d'un magasin (pickAisle, pickStore) ;
// - « Ranger les articles » après un changement de magasin (openTidySheet).
//
// createItemSheets(screen) reçoit ce que ces feuilles empruntent à l'écran
// de la liste : screen.view (la vue calculée à chaque dessin, relue à chaque
// fois), listId, editable(), showPhoto, deleteWithUndo, openAddSubtask,
// swipes, et les petits textes participantLabel, reservationText,
// assignText.
import { isShoppingList, isWishList } from '../list-types.js';
import { formatPrice, parsePrice, priceInputText, cleanLink, LINK_MAX } from '../wishes.js';
import { h, icon, iconButton, field, replace, errorNote, LABEL_INPUT, openPickerOnClick } from '../dom.js';
import { errorMessage } from '../api.js';
import * as actions from '../actions.js';
import { shrinkPhoto, PhotoError, createImagePicker } from '../photo.js';
import { todayKey, addDays, dueDateLabel, PRIORITY_LABELS } from '../format.js';
import { assignablePeople, memberNames, listOptions, storeChoices, offeredAislesFor } from '../store.js';
import { parentOf } from '../subtasks.js';
import { app, onDataChange, refreshData } from '../app.js';
import { openSheet, confirmDialog, toast, onPc } from '../ui.js';
import { itemWords, wordKind, byKind } from '../words.js';
import { t, compareText, currencyName, formatList } from '../i18n.js';

const capitalized = (word) => word.charAt(0).toUpperCase() + word.slice(1);
import { readBarcode, prepareReader, normalizeBarcode, ImageUnreadable } from '../barcode.js';
import { modeOf, peopleOf } from '../assign.js';
import { openCreateReference } from '../create-reference.js';
import { recordUndo, forgetUndo, beforeOf } from '../undo.js';
import { keycap } from '../shortcuts.js';
import { WEEKDAYS, MONTH_WEEKS, parseRepeat, makeRepeat, isOccurrence, firstOccurrence, occurrenceAfter, withoutInterval, weekdayOf, monthWeekOf, repeatSentence } from '../repeat.js';
import { repeatEveryControl } from './repeat-every.js';
import { createViewfinder } from './viewfinder.js';
import { timeLabel, isDueTime } from '../due-time.js';
import { cleanReminders, withoutTimeRules, remindersSummary, reminderLabel } from '../reminders.js';
import { remindersField, customReminderPanel } from './reminders-field.js';

export function createItemSheets(screen) {
  const { listId, editable, showPhoto, participantLabel, swipes, reservationText, openAddSubtask, deleteWithUndo, assignText } = screen;

  // --- Réservation d'un souhait (listes d'envies), avec cotisation ---
  // Le bloc n'existe que si le serveur a envoyé les réservations de cette
  // liste : jamais pour le bénéficiaire (rien du tout, pas même un bloc vide).
  // Selon l'état du souhait :
  // - libre : interrupteur « Ouvert à d'autres » (désactivé au départ) et
  //   « Réserver » ;
  // - réservé : les participants, « Ouvert à d'autres » le cas échéant ;
  //   « Participer » (ouvert, je n'y suis pas), « Quitter » et
  //   l'interrupteur (j'y suis) ; gestionnaire : « Retirer » chaque
  //   participant et « Libérer » tout le souhait ;
  // - reçu : plus rien (les réservations ne sont plus affichées).
  // En ligne seulement : hors ligne, tout est inactif, avec une explication.
  // Renvoie { el, paint, dispose } ou null.
  function reservationBlock(item) {
    if (!screen.view?.reservations) return null;
    const el = h('div', { class: 'field' });
    let busy = false;
    let openWanted = false; // « Ouvert à d'autres » pour une nouvelle réservation
    const run = async (action, done) => {
      busy = true;
      paint();
      try {
        await action();
        if (done) toast(done, { low: true });
      } catch (err) {
        toast(errorMessage(err), { low: true });
        refreshData({ quiet: true }); // état à jour (« Déjà réservé. »)
      }
      busy = false;
      paint();
    };
    const button = (cls, iconName, label, onClick, extra = {}) => h('button', {
      class: `btn ${cls}`, type: 'button', disabled: busy || !navigator.onLine, onClick, ...extra,
    }, icon(iconName, 'icon--sm'), label);
    const openSwitch = (checked, onToggle) => h('div', { class: 'card' }, h('div', { class: 'toggle-row' },
      h('div', { class: 'grow' },
        h('span', { class: 'row__title', id: `open-${item.id}` }, t('liste.envies.ouvert')),
        h('span', { class: 'row__sub' }, t('liste.envies.ouvert.detail'))),
      h('button', {
        class: 'switch', type: 'button', role: 'switch', 'aria-checked': String(checked), 'aria-labelledby': `open-${item.id}`,
        disabled: busy || !navigator.onLine, onClick: onToggle,
      })));
    function paint() {
      const reservations = screen.view?.reservations;
      const latest = app.data.items.get(item.id) ?? item;
      el.hidden = !reservations || latest.checked;
      if (el.hidden) return;
      const current = reservations.get(item.id);
      const participants = current?.participants ?? [];
      const mine = participants.some((p) => p.userId === app.user.id);
      const manager = Boolean(screen.view.list.isOwner);
      const list = screen.view.list;
      const hidden = list.forName ? null : list.forDisplayName ?? list.members?.find((m) => m.isOwner)?.displayName;
      let content;
      if (!participants.length) {
        content = [
          h('p', { class: 'field__value' }, t('liste.envies.pasReserve')),
          openSwitch(openWanted, () => {
            openWanted = !openWanted;
            paint();
          }),
          button('btn--primary btn--block', 'gift', t('liste.envies.reserver'), () => run(() => actions.reserveWish(item.id, openWanted), t('liste.envies.reserve'))),
        ];
      } else {
        content = [
          h('p', { class: 'field__value' }, reservationText(current), current.open ? ` · ${t('liste.envies.ouvert')}` : ''),
          // Ouvrir ou fermer : les participants, et le gestionnaire (même s'il n'y a que des visiteurs)
          mine || manager ? openSwitch(current.open, () => run(() => actions.setWishOpen(item.id, !current.open))) : null,
          !mine && current.open ? button('btn--primary btn--block', 'plus', t('liste.envies.participer'), () => run(() => actions.reserveWish(item.id), t('liste.envies.participez'))) : null,
          mine ? button('btn--secondary btn--block', 'close', t('liste.envies.quitter'), () => run(() => actions.leaveWish(item.id), t('liste.envies.neParticipezPlus'))) : null,
          // Gestionnaire : retirer un participant, ou libérer tout le souhait
          manager ? h('div', { class: 'stack stack--sm' },
            participants.some((p) => p.userId !== app.user.id) ? h('div', { class: 'card list-options' }, participants.filter((p) => p.userId !== app.user.id).map((p) => h('div', { class: 'toggle-row' },
              h('span', { class: 'grow' }, participantLabel(p)),
              // Un visiteur du lien public : retiré par son identifiant opaque (v<numéro>)
              button('btn--danger-outline btn--sm', 'close', t('liste.retirer'), () => run(() => (p.viaLink ? actions.removeWishVisitor(item.id, p.visitorId) : actions.removeWishParticipant(item.id, p.userId)), t('liste.envies.neParticipePlus', { name: p.displayName })), { 'aria-label': t('liste.envies.retirer.nom', { name: participantLabel(p) }) })))) : null,
            button('btn--danger-outline btn--block', 'close', t('liste.envies.liberer'), () => run(() => actions.releaseWish(item.id), t('liste.envies.liberee')))) : null,
        ];
      }
      replace(el,
        h('span', { class: 'field__label' }, t('liste.envies.reservation')),
        content,
        !navigator.onLine ? h('p', { class: 'field__hint' }, t('liste.envies.horsLigne')) : null,
        hidden ? h('p', { class: 'field__hint' }, t('liste.envies.jamaisMontrees', { name: hidden })) : null);
    }
    window.addEventListener('online', paint);
    window.addEventListener('offline', paint);
    paint();
    return {
      el,
      paint,
      dispose: () => {
        window.removeEventListener('online', paint);
        window.removeEventListener('offline', paint);
      },
    };
  }

  // Lien d'un souhait : « Ouvrir le lien », dans un nouvel onglet, sans
  // transmettre d'où l'on vient ; seulement une adresse http ou https
  const linkButton = (link) => {
    const safe = cleanLink(link ?? '');
    return safe ? h('a', { class: 'btn btn--secondary btn--sm', href: safe, target: '_blank', rel: 'noopener noreferrer' }, icon('link', 'icon--sm'), t('liste.envies.ouvrirLien')) : null;
  };

  // --- Feuille « Article » : nom, quantité, note, rayon (ou magasin) ---

  function openItemSheet(item) {
    swipes.close(); // une ligne ouverte se referme
    if (!editable()) return openItemView(item); // passée en lecture seule entre-temps
    const multi = Boolean(screen.view?.multi);
    const isShopping = isShoppingList(screen.view?.list) && !multi; // rayon seulement hors « multi »
    const words = itemWords(screen.view?.list); // « article », « élément » ou « souhait »
    const kind = wordKind(screen.view?.list); // phrases entières de cette sorte de liste (byKind)
    const wishes = isWishList(screen.view?.list);
    const name = h('input', { class: 'input', ...LABEL_INPUT, value: item.name, maxlength: '100' });
    // Souhait : lien web (http ou https) et prix indicatif, facultatifs
    const linkInput = h('input', { class: 'input', type: 'url', inputmode: 'url', value: item.link ?? '', maxlength: String(LINK_MAX), autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', placeholder: 'https://…' });
    const linkField = field(t('liste.fiche.lien'), linkInput);
    const priceInput = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: priceInputText(item.priceCents), maxlength: '12', autocomplete: 'off', placeholder: t('liste.fiche.prix.exemple') });
    const priceField = field(t('liste.fiche.prix'), priceInput, { aside: t('liste.fiche.prix.unite', { currency: currencyName() }) });
    const reservation = wishes ? reservationBlock(item) : null;
    const quantity = h('input', { class: 'input', type: 'text', value: item.quantity, maxlength: '30', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off' });
    const note = h('textarea', { class: 'input input--area', rows: '2', maxlength: '500', autocomplete: 'off', autocapitalize: 'sentences' });
    note.value = item.note;
    let aisleId = item.aisleId;
    const aisleLabel = h('span');
    const showAisle = () => {
      aisleLabel.textContent = app.data.aisles.find((a) => a.id === aisleId)?.name ?? t('liste.sansRayon');
    };
    showAisle();
    const aisleButton = h('button', {
      class: 'input input--select',
      type: 'button',
      onClick: async () => {
        const chosen = await pickAisle({ title: t('liste.rayon'), current: aisleId, keep: aisleId, confirmLabel: t('liste.choisir') });
        if (chosen !== undefined) {
          aisleId = chosen;
          showAisle();
        }
      },
    }, aisleLabel, icon('chev-d'));
    // Magasin de l'article (liste « multi »)
    let storeId = item.storeId ?? null;
    const storeLabel = h('span', { class: 'input__value', id: 'item-store-value' });
    const showStore = () => replace(storeLabel, icon('store', 'icon--sm'), storeName(storeId) ?? t('liste.sansMagasin'));
    showStore();
    // Nom lu : « Magasin », puis le magasin affiché (audit A11Y-01)
    const storeButton = h('button', {
      class: 'input input--select',
      type: 'button',
      'aria-labelledby': 'store-label item-store-value',
      onClick: async () => {
        const chosen = await pickStore({ title: t('liste.magasin'), current: storeId, keep: storeId, confirmLabel: t('liste.choisir') });
        if (chosen !== undefined) {
          storeId = chosen;
          showStore();
        }
      },
    }, storeLabel, icon('chev-d'));

    // Libellé « Article » / « Élément », jamais « Nom » (voir LABEL_INPUT)
    const nameField = field(capitalized(words.one), name);
    const error = errorNote();

    // --- Priorité et échéance (listes autres que les courses, chacune si
    // elle est activée pour la liste). Les deux champs existent toujours dans
    // une telle liste ; un réglage désactivé, même pendant que la fiche est
    // ouverte, les cache, et ils ne sont alors jamais envoyés.
    const classic = !isShoppingList(screen.view?.list);
    const options = () => listOptions(app.data.lists.get(listId));
    let priority = item.priority ?? 'normal';
    let dueDate = item.dueDate ?? null;
    // Échéance enregistrée (base de comparaison à l'enregistrement ; avancée
    // par « Passer cette fois », qui s'enregistre tout de suite)
    let savedDue = item.dueDate ?? null;
    // Priorité : trois choix ; le choix actif a une coche ET son texte
    const priorityOptions = [['low', t('liste.fiche.priorite.basse')], ['normal', t('liste.fiche.priorite.normale')], ['high', t('liste.fiche.priorite.elevee')]].map(([value, label]) => {
      const option = h('button', { class: 'segmented__opt', type: 'button', role: 'radio', onClick: () => {
        priority = value;
        drawPriority();
      } });
      option.dataset.value = value;
      option.dataset.label = label;
      return option;
    });
    const drawPriority = () => {
      for (const option of priorityOptions) {
        const on = option.dataset.value === priority;
        option.setAttribute('aria-checked', String(on));
        replace(option, on ? icon('check', 'icon--sm icon--check') : null, option.dataset.label);
      }
    };
    drawPriority();
    // Échéance : le vrai sélecteur de date du téléphone (date seule, sans
    // heure), posé, invisible, sur un bouton qui affiche la date en français ;
    // raccourcis dessous. Aucune saisie au clavier.
    const dueText = h('span', { class: 'input__value' });
    const dateInput = h('input', { class: 'due-picker__input', type: 'date', min: '2000-01-01', max: '2100-12-31' });
    // Sur ordinateur, un clic ouvre aussi le calendrier
    openPickerOnClick(dateInput);
    dateInput.addEventListener('change', () => {
      if (dateInput.value) dueDate = dateInput.value;
      drawDue();
    });
    const clearDue = h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onClick: () => {
      dueDate = null;
      drawDue();
    } }, t('liste.effacer'));
    let redrawAssign = null; // « Pour » (plus bas) : « Chacun son tour » suit la répétition
    let redrawSummaries = null; // lignes résumées des sous-pages (plus bas)
    const drawDue = () => {
      const label = dueDate ? dueDateLabel(dueDate) : t('liste.fiche.aucuneEcheance');
      replace(dueText, icon('calendar', 'icon--sm'), label);
      dateInput.value = dueDate ?? '';
      dateInput.setAttribute('aria-label', t('liste.fiche.echeance.choisir', { label }));
      clearDue.disabled = !dueDate;
      // Plus d'échéance : plus de répétition (une répétition en demande une)
      if (!dueDate && repeatKind) {
        repeatKind = '';
        repeatEvery = 1;
        repeat = null;
      }
      drawRepeat();
      drawTime();
      redrawAssign?.();
    };
    const shortcut = (label, days) => h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onClick: () => {
      dueDate = addDays(todayKey(), days);
      drawDue();
    } }, label);

    // --- Se répète (décisions du 11 novembre 2026, repeat.js ; un seul
    // réglage « Tous les N … » depuis le 3 décembre 2026) : seulement avec
    // l'option « Échéance ». Jamais, ou tous les N jours, semaines (jours
    // choisis, au moins un), mois (le jour choisi, ou « le 1er lundi ») ou
    // ans. Choisir une répétition pose l'échéance si elle manque ou si elle
    // ne tombe pas sur la règle ; effacer l'échéance arrête la répétition.
    // Une phrase résume la règle.
    let repeat = item.repeat ?? null;
    const parsedRepeat = parseRepeat(repeat);
    let repeatKind = parsedRepeat?.kind ?? '';
    let repeatEvery = parsedRepeat?.every ?? 1;
    let repeatDays = parsedRepeat?.days ?? [];
    let monthDay = parsedRepeat?.monthDay ?? null;
    // Chaque mois : un jour précis (« le 5 ») ou un jour de la semaine (« le
    // 1er lundi », « le dernier vendredi » ; complément du 11 novembre 2026)
    let monthMode = parsedRepeat?.nth ? 'week' : 'day';
    let monthNth = parsedRepeat?.nth ?? null;
    let monthWeekday = parsedRepeat?.weekday ?? null;
    const savedRepeat = item.repeat ?? null;
    // Jour du mois, rang… : la liste de choix du téléphone, posée,
    // invisible, sur un champ qui affiche le choix (comme l'échéance)
    const nativePicker = (select) => {
      const text = h('span', { class: 'input__value' });
      return { text, el: h('div', { class: 'due-picker' }, h('span', { class: 'input input--select', 'aria-hidden': 'true' }, text, icon('chev-d')), select) };
    };
    // « Jamais » ou « Tous les [N] [unité] » (screens/repeat-every.js)
    const everyControl = repeatEveryControl({ onChange: ({ unit, every }) => {
      repeatKind = unit;
      repeatEvery = every;
      applyRepeat();
    } });
    // Jours de la semaine : pastilles Lu … Di, appuyées ou non
    const dayButtons = WEEKDAYS.map(([day, short, long]) => {
      const button = h('button', { class: 'weekdays__opt', type: 'button', 'aria-label': t(long), onClick: () => {
        const on = repeatDays.includes(day);
        if (on && repeatDays.length === 1) return; // au moins un jour
        repeatDays = on ? repeatDays.filter((d) => d !== day) : [...repeatDays, day];
        applyRepeat();
      } }, t(short));
      button.dataset.day = String(day);
      return button;
    });
    const daysRow = h('div', { class: 'weekdays', role: 'group', 'aria-label': t('liste.fiche.repete.jours') }, dayButtons);
    const monthSelect = h('select', { class: 'due-picker__input' },
      Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1) }, t('liste.fiche.repete.leJour', { count: i + 1 }))));
    const monthPicker = nativePicker(monthSelect);
    monthSelect.addEventListener('change', () => {
      monthDay = Number(monthSelect.value);
      applyRepeat();
    });
    const modeSelect = h('select', { class: 'due-picker__input' },
      h('option', { value: 'day' }, t('liste.fiche.repete.mode.jourMois.choix')),
      h('option', { value: 'week' }, t('liste.fiche.repete.mode.jourSemaine.choix')));
    const modePicker = nativePicker(modeSelect);
    modeSelect.addEventListener('change', () => {
      monthMode = modeSelect.value;
      applyRepeat();
    });
    const nthSelect = h('select', { class: 'due-picker__input' }, MONTH_WEEKS.map(([n, label]) => h('option', { value: String(n) }, t('liste.fiche.repete.leRang', { rank: t(label) }))));
    const nthPicker = nativePicker(nthSelect);
    nthSelect.addEventListener('change', () => {
      monthNth = Number(nthSelect.value);
      applyRepeat();
    });
    const weekdaySelect = h('select', { class: 'due-picker__input' }, WEEKDAYS.map(([day, , long]) => h('option', { value: String(day) }, t(long))));
    const weekdayPicker = nativePicker(weekdaySelect);
    weekdaySelect.addEventListener('change', () => {
      monthWeekday = Number(weekdaySelect.value);
      applyRepeat();
    });
    const monthWeekRow = h('div', { class: 'time-row' }, nthPicker.el, weekdayPicker.el);
    const repeatNote = h('p', { class: 'field__hint' });
    // « Passer cette fois » : seulement sur la règle et la date ENREGISTRÉES
    const skipButton = h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onClick: () => skipOnce() }, t('liste.fiche.passer'));
    const skipRow = h('div', { class: 'due-shortcuts' }, skipButton);
    // Règle choisie -> repeat ; date posée si besoin
    const applyRepeat = () => {
      const base = dueDate ?? todayKey();
      if (repeatKind === 'week' && !repeatDays.length) repeatDays = [weekdayOf(base)];
      if (repeatKind === 'month' && !monthDay) monthDay = Number(base.slice(8));
      // « Le 1er lundi » : par défaut, le rang et le jour de l'échéance
      if (repeatKind === 'month' && monthMode === 'week') {
        if (!monthNth) monthNth = monthWeekOf(base);
        if (!monthWeekday) monthWeekday = weekdayOf(base);
      }
      const byWeek = repeatKind === 'month' && monthMode === 'week';
      repeat = repeatKind ? makeRepeat(repeatKind, { every: repeatEvery, days: repeatDays, monthDay: monthDay ?? 1, ...(byWeek ? { nth: monthNth, weekday: monthWeekday } : {}) }) : null;
      if (repeat && (!dueDate || !isOccurrence(repeat, dueDate, dueDate))) {
        // Tous les N : la première date est la prochaine de la règle à
        // partir d'aujourd'hui (les semaines, mois ou années se comptent
        // ensuite à partir d'elle)
        dueDate = firstOccurrence(withoutInterval(repeat), todayKey());
      }
      drawDue();
    };
    function drawRepeat() {
      const label = repeat ? repeatSentence(repeat) : t('liste.fiche.jamais');
      everyControl.set({ unit: repeatKind, every: repeatEvery, label: t('liste.fiche.repete.changer', { label }) });
      daysRow.hidden = repeatKind !== 'week';
      for (const button of dayButtons) button.setAttribute('aria-pressed', String(repeatDays.includes(Number(button.dataset.day))));
      modePicker.el.hidden = repeatKind !== 'month';
      modeSelect.value = monthMode;
      modePicker.text.textContent = monthMode === 'week' ? t('liste.fiche.repete.mode.jourSemaine') : t('liste.fiche.repete.mode.jourMois');
      modeSelect.setAttribute('aria-label', t('liste.fiche.repete.mode.changer', { label: modePicker.text.textContent }));
      monthWeekRow.hidden = repeatKind !== 'month' || monthMode !== 'week';
      nthSelect.value = String(monthNth ?? 1);
      nthPicker.text.textContent = t('liste.fiche.repete.leRang', { rank: t(MONTH_WEEKS.find(([n]) => n === (monthNth ?? 1))[1]) });
      nthSelect.setAttribute('aria-label', t('liste.fiche.repete.rang.changer', { label: nthPicker.text.textContent }));
      weekdaySelect.value = String(monthWeekday ?? 1);
      weekdayPicker.text.textContent = t(WEEKDAYS.find(([d]) => d === (monthWeekday ?? 1))[2]);
      weekdaySelect.setAttribute('aria-label', t('liste.fiche.repete.jourSemaine.changer', { label: weekdayPicker.text.textContent }));
      monthPicker.el.hidden = repeatKind !== 'month' || monthMode !== 'day';
      monthSelect.value = String(monthDay ?? 1);
      // « Le 5 de chaque mois » ; tous les N mois : « Le 5 » (la phrase dessous dit le reste)
      monthPicker.text.textContent = repeatEvery > 1 ? t('liste.fiche.repete.leJour', { count: monthDay ?? 1 })
        : monthDay === 1 || !monthDay ? t('liste.fiche.repete.chaqueMois.premier') : t('liste.fiche.repete.chaqueMois', { count: monthDay });
      monthSelect.setAttribute('aria-label', t('liste.fiche.repete.jourMois.changer', { label: monthPicker.text.textContent }));
      repeatNote.textContent = repeat ? repeatSentence(repeat) : '';
      repeatNote.hidden = !repeat;
      const saved = app.data.items.get(item.id);
      skipRow.hidden = !(saved && !saved.checked && actions.repeatsNow(saved) && repeat === savedRepeat && repeat === saved.repeat && dueDate === savedDue);
    }
    // « Passer cette fois » : la date avance d'un cran (même règle, même
    // calcul que si la tâche était cochée), sans la cocher ; enregistré tout
    // de suite, avec « Annuler ». Les autres voient « Modifié par ».
    const moveSaved = (from, to) => {
      if (dueDate === from) dueDate = to;
      savedDue = to;
      drawDue();
      initialSnapshot = snapshot();
    };
    const skipOnce = async () => {
      const saved = app.data.items.get(item.id);
      const next = saved ? actions.nextDueOf(saved) : null;
      if (!next || !editable()) return;
      const before = { dueDate: saved.dueDate };
      const entry = { kind: 'update', itemId: item.id, name: saved.name, before, after: { dueDate: next } };
      recordUndo(listId, entry);
      mine = true;
      await actions.updateItem(saved, { dueDate: next });
      mine = false;
      seen = contentOf(app.data.items.get(item.id) ?? saved);
      moveSaved(before.dueDate, next);
      toast(t('liste.prochaineFois', { date: dueDateLabel(next) }), { action: pc ? t('liste.annuler.pc') : t('liste.annuler'), onAction: async () => {
        forgetUndo(listId, (e) => e === entry);
        const current = app.data.items.get(item.id);
        if (!current || current.dueDate !== next) return;
        mine = true;
        await actions.updateItem(current, before);
        mine = false;
        seen = contentOf(app.data.items.get(item.id) ?? current);
        moveSaved(next, before.dueDate);
      } });
    };
    // --- Heure et rappels (décisions du 11 novembre 2026, due-time.js ;
    // deux rappels depuis le 4 décembre 2026, docs/cadrage-rappels.md) :
    // seulement avec une date (effacer la date efface l'heure et les
    // rappels ; effacer l'heure retire les rappels « avant l'heure » et
    // garde ceux « à une heure précise »). L'heure : le sélecteur d'heure du
    // téléphone, posé, invisible, sur un champ qui l'affiche ; « Effacer » à
    // côté. Les rappels : la liste commune de reminders.js
    // (screens/reminders-field.js).
    let dueTime = item.dueTime ?? null;
    const savedDueTime = item.dueTime ?? null;
    let reminders = [...(item.reminders ?? [])];
    const savedReminders = JSON.stringify(item.reminders ?? []);
    const timeText = h('span', { class: 'input__value' });
    const timeInput = h('input', { class: 'due-picker__input', type: 'time', step: '60' });
    openPickerOnClick(timeInput);
    timeInput.addEventListener('change', () => {
      if (isDueTime(timeInput.value)) dueTime = timeInput.value;
      drawTime();
    });
    const clearTime = h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onClick: () => {
      dueTime = null;
      drawTime();
    } }, t('liste.effacer'));
    const timeRow = h('div', { class: 'time-row' },
      h('div', { class: 'due-picker' }, h('span', { class: 'input input--select', 'aria-hidden': 'true' }, timeText, icon('chev-d')), timeInput),
      clearTime);
    const remindersControl = remindersField({
      onChange: (rules) => {
        reminders = rules;
        drawTime();
      },
      onCustom: (request) => openCustomReminder(request),
    });
    const timeField = h('div', { class: 'field' }, h('span', { class: 'field__label', 'aria-hidden': 'true' }, t('liste.fiche.heure')), timeRow);
    const remindField = remindersControl.element;
    function drawTime() {
      if (!dueDate) dueTime = null;
      if (!dueDate) reminders = [];
      else if (!dueTime) reminders = withoutTimeRules(reminders);
      const label = dueTime ? timeLabel(dueTime) : t('liste.fiche.aucuneHeure');
      replace(timeText, icon('clock', 'icon--sm'), label);
      timeInput.value = dueTime ?? '';
      timeInput.setAttribute('aria-label', t('liste.fiche.heure.choisir', { label }));
      clearTime.disabled = !dueTime;
      const withDue = options().due;
      // Texte d'aide : à qui part le rappel (voir server/notify.js)
      remindersControl.set({
        rules: reminders, hasTime: Boolean(dueTime), time: dueTime,
        hint: options().assign ? t('liste.fiche.rappel.aide.pour') : t('liste.fiche.rappel.aide'),
      });
      timeField.hidden = !withDue || !dueDate;
      // Rappels proposés même sans notifications sur le serveur : ils
      // arrivent alors dans la page Notifications ; avec une date seulement,
      // la liste « sans heure » (La veille à 18:00, Le jour même à 8:00)
      remindField.hidden = !withDue || !dueDate;
    }

    drawDue();
    const priorityField = h('div', { class: 'field' },
      h('span', { class: 'field__label', id: 'priority-label' }, t('liste.fiche.priorite')),
      h('div', { class: 'segmented', role: 'radiogroup', 'aria-labelledby': 'priority-label' }, priorityOptions));
    // Date (sous-page « Échéance ») : « Effacer » à droite du champ, comme
    // l'heure ; trois raccourcis de même largeur, sur une ligne
    const weekShortcut = shortcut(t('liste.fiche.date.semaine'), 7);
    weekShortcut.setAttribute('aria-label', t('liste.fiche.date.semaine.lecture'));
    const dueField = h('div', { class: 'field' },
      h('span', { class: 'field__label', 'aria-hidden': 'true' }, t('liste.fiche.date')),
      h('div', { class: 'time-row' }, h('div', { class: 'due-picker' }, h('span', { class: 'input input--select', 'aria-hidden': 'true' }, dueText, icon('chev-d')), dateInput), clearDue),
      h('div', { class: 'due-shortcuts due-shortcuts--row' }, shortcut(t('liste.fiche.date.aujourdhui'), 0), shortcut(t('liste.fiche.date.demain'), 1), weekShortcut));
    // --- Pour (attribution, décisions du 11 novembre 2026) : seulement si
    // l'option « Attribution » de la liste est activée. « Personne », « Moi »
    // (si je peux modifier la liste), les autres personnes qui peuvent la
    // modifier, puis « Plusieurs personnes… » et, pour une tâche qui se
    // répète, « Chacun son tour… » (assign.js) : les prénoms en pastilles, à
    // toucher (chacun son tour : dans l'ordre du tour). Le serveur revérifie.
    let assignee = item.assignedTo ?? null;
    let assignMode = modeOf(item);
    let assignPeople = [...peopleOf(item)];
    const savedAssign = JSON.stringify([item.assignedTo ?? null, modeOf(item), peopleOf(item)]);
    const assignSelect = h('select', { class: 'due-picker__input' });
    const assignPicker = nativePicker(assignSelect);
    assignSelect.addEventListener('change', () => {
      const value = assignSelect.value;
      if (value === 'all' || value === 'turn') {
        // Personnes déjà choisies gardées ; sinon, la personne actuelle d'abord
        if (assignMode === 'one') assignPeople = assignee !== null ? [assignee] : [];
        assignMode = value;
      } else {
        assignMode = 'one';
        assignPeople = [];
        assignee = value ? Number(value) : null;
      }
      drawAssign();
    });
    const peopleRow = h('div', { class: 'people-picker', role: 'group', 'aria-label': t('liste.fiche.pour.personnes') });
    const peopleHint = h('p', { class: 'field__hint' });
    function drawAssign() {
      const list = app.data.lists.get(listId);
      const people = assignablePeople(list);
      const names = memberNames(list);
      const nameOf = (id) => (id === app.user.id ? t('liste.moi') : names.get(id) ?? t('liste.fiche.ancienMembre'));
      // Plus de répétition : « chacun son tour » redevient la personne de cette fois
      if (assignMode === 'turn' && !repeat) {
        assignMode = 'one';
        assignee = assignee !== null && assignPeople.includes(assignee) ? assignee : assignPeople[0] ?? null;
        assignPeople = [];
      }
      const choices = [['', t('liste.personne')]];
      if (people.some((p) => p.id === app.user.id)) choices.push([String(app.user.id), t('liste.moi')]);
      for (const person of people) if (person.id !== app.user.id) choices.push([String(person.id), person.displayName]);
      // Personne déjà attribuée qui ne serait plus dans les choix : gardée,
      // pour ne rien changer sans le vouloir
      if (assignMode === 'one' && assignee !== null && !choices.some(([value]) => value === String(assignee))) {
        choices.push([String(assignee), nameOf(assignee)]);
      }
      if (people.length >= 2) {
        choices.push(['all', t('liste.fiche.pour.plusieurs.choix')]);
        if (repeat || assignMode === 'turn') choices.push(['turn', t('liste.fiche.pour.tour.choix')]);
      }
      assignSelect.replaceChildren(...choices.map(([value, label]) => h('option', { value }, label)));
      assignSelect.value = assignMode === 'one' ? (assignee === null ? '' : String(assignee)) : assignMode;
      const label = assignMode === 'all' ? t('liste.fiche.pour.plusieurs') : assignMode === 'turn' ? t('liste.fiche.pour.tour')
        : choices.find(([value]) => value === assignSelect.value)?.[1] ?? t('liste.personne');
      replace(assignPicker.text, icon(assignMode === 'turn' ? 'repeat' : assignMode === 'all' ? 'users' : 'user', 'icon--sm'), label);
      assignSelect.setAttribute('aria-label', t('liste.fiche.pour.changer', { label }));
      // Pastilles des personnes (plusieurs, ou chacun son tour : numéro dans le tour)
      peopleRow.hidden = assignMode === 'one';
      peopleHint.hidden = assignMode === 'one';
      if (assignMode === 'one') return;
      // Les personnes choisies d'abord, dans l'ordre (du tour), puis les autres
      const ids = [...new Set([...assignPeople, ...people.map((p) => p.id)])];
      replace(peopleRow, ids.map((id) => {
        const rank = assignPeople.indexOf(id);
        const on = rank >= 0;
        const text = assignMode === 'turn' && on ? `${rank + 1} · ${nameOf(id)}` : nameOf(id);
        return h('button', {
          class: 'weekdays__opt', type: 'button', 'aria-pressed': String(on),
          'aria-label': assignMode === 'turn' && on ? t('liste.fiche.pour.rang', { name: nameOf(id), rank: rank + 1 }) : nameOf(id),
          onClick: () => {
            assignPeople = on ? assignPeople.filter((p) => p !== id) : [...assignPeople, id];
            drawAssign();
          },
        }, text);
      }));
      // Chacun son tour : la personne de cette fois (l'actuelle si elle reste dans le tour, sinon la première)
      const current = assignee !== null && assignPeople.includes(assignee) ? assignee : assignPeople[0] ?? null;
      peopleHint.textContent = assignMode === 'all'
        ? t('liste.fiche.pour.plusieurs.aide')
        : current !== null ? t('liste.fiche.pour.tour.aide.cetteFois', { name: nameOf(current) }) : t('liste.fiche.pour.tour.aide');
    }
    drawAssign();
    redrawAssign = drawAssign;
    const assignField = h('div', { class: 'field' },
      h('span', { class: 'field__label', 'aria-hidden': 'true' }, t('liste.fiche.pour')),
      assignPicker.el, peopleRow, peopleHint);

    const repeatField = h('div', { class: 'field' },
      h('span', { class: 'field__label', 'aria-hidden': 'true' }, t('liste.fiche.repete')),
      everyControl.element, daysRow, modePicker.el, monthPicker.el, monthWeekRow, repeatNote, skipRow);
    const showOptions = () => {
      const { priority: withPriority, due: withDue } = options();
      // Un champ qui disparaît perd le curseur (clavier ou calendrier refermé)
      for (const [fieldEl, shown] of [[priorityField, withPriority], [dueField, withDue], [repeatField, withDue], [assignField, options().assign]]) {
        if (!shown && fieldEl.contains(document.activeElement)) document.activeElement.blur();
        fieldEl.hidden = !shown;
      }
      drawTime(); // heure et rappel : avec l'échéance, et seulement avec une date
      redrawSummaries?.();
    };
    showOptions();

    // « Personnalisé… » : la sous-page « Rappel personnalisé » DANS la
    // sous-page « Échéance » (flèche « < » vers « Échéance ») ; rien n'est
    // changé avant « OK ». Fiche sans sous-pages (envies) : une feuille
    // par-dessus la fiche.
    const customPage = h('div', { class: 'reminder-sub stack', hidden: true });
    let customOpen = false;
    // Une tâche qui se répète revient-elle avant ce moment ? (la fois d'avant
    // est l'échéance en cours jusqu'à ce qu'elle soit cochée : un rappel
    // plus tôt que le jour de la fois d'avant ne partirait jamais)
    const comesBackBefore = (at) => {
      if (!repeat || !dueDate) return false;
      const next = occurrenceAfter(repeat, dueDate, dueDate);
      if (!next) return false;
      const day = (key) => new Date(`${key}T00:00:00Z`).getTime();
      const gap = Math.round((day(next) - day(dueDate)) / 86400000);
      const [y, m, d] = dueDate.split('-').map(Number);
      return at < new Date(y, m - 1, d - gap).getTime();
    };
    function closeCustom() {
      if (!customOpen) return false;
      customOpen = false;
      customPage.hidden = true;
      replace(customPage);
      dueSub?.page.classList.remove('is-custom');
      // Retour au titre de « Échéance » (tabindex="-1"), jamais un champ
      dueSub?.heading.focus();
      return true;
    }
    function openCustomReminder({ index, rule, other }) {
      const apply = (value) => {
        const next = [...reminders];
        next[index] = value;
        reminders = next.filter(Boolean);
        drawTime();
      };
      const panelOf = (onCancel, onOk) => customReminderPanel({
        kind: 'task', date: dueDate, time: dueTime, rule, other, repeats: Boolean(repeat), comesBackBefore, onCancel, onOk,
      });
      if (!dueSub) {
        const stacked = openSheet({ title: t('rappels.perso.titre'), content: panelOf(() => stacked.close(), (value) => {
          stacked.close();
          apply(value);
        }).element });
        return;
      }
      const customHeading = h('h3', { class: 'subpage__title', tabindex: '-1' }, t('rappels.perso.titre'));
      replace(customPage,
        h('div', { class: 'subpage__bar' },
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('rappels.perso.retour'), onClick: () => closeCustom() }, icon('chev-l')),
          customHeading),
        panelOf(() => closeCustom(), (value) => {
          closeCustom();
          apply(value);
        }).element);
      customOpen = true;
      customPage.hidden = false;
      dueSub.page.classList.add('is-custom');
      form.closest('.sheet, .pc-drawer')?.scrollTo?.(0, 0);
      // Le titre de la sous-page (tabindex="-1"), jamais un champ
      customHeading.focus();
    }

    // --- Sous-pages (décision du 11 novembre 2026 : la fiche d'une tâche
    // devenait trop longue). La fiche garde la priorité et trois lignes
    // résumées : « Échéance » (date, heure, rappel), « Se répète », « Pour ».
    // Toucher une ligne ouvre sa sous-page DANS la fiche (« ‹ » et le titre
    // en haut) ; rien n'est enregistré en revenant : la disquette enregistre
    // tout, la croix abandonne tout. Échap et le geste Retour du téléphone
    // ramènent d'abord à la fiche (setBack, ui.js). La fiche prend la hauteur
    // de la sous-page (pas de grand vide : décision du propriétaire). Aucun
    // champ ne prend le curseur : le focus va au titre.
    const tasks = classic && !wishes;
    const subpages = [];
    let currentSub = null;
    const subpage = (title, iconName, children) => {
      const heading = h('h3', { class: 'subpage__title', tabindex: '-1' }, title);
      const page = h('div', { class: 'subpage stack' },
        h('div', { class: 'subpage__bar' },
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': t('liste.fiche.retour'), onClick: () => leaveSub() }, icon('chev-l')),
          heading),
        children);
      const summary = h('span', { class: 'row__sub' });
      const row = h('button', { class: 'row', type: 'button', onClick: () => enterSub(entry) },
        h('span', { class: 'row__icon', 'aria-hidden': 'true' }, icon(iconName)),
        h('span', { class: 'row__body' }, h('span', { class: 'row__title' }, title), summary),
        icon('chev-r'));
      const entry = { title, page, row, summary, heading };
      subpages.push(entry);
      return entry;
    };
    const dueSub = tasks ? subpage(t('liste.fiche.echeance'), 'calendar', [dueField, timeField, remindField, customPage]) : null;
    const repeatSub = tasks ? subpage(t('liste.fiche.repete'), 'repeat', [repeatField]) : null;
    const assignSub = tasks ? subpage(t('liste.fiche.pour'), 'users', [assignField]) : null;

    // --- Sous-tâche de… (option « Sous-tâches », subtasks.js) : ranger la
    // tâche sous une tâche principale de la liste, ou « Aucune ». Une tâche
    // qui a des sous-tâches, ou qui se répète, ne peut pas devenir une
    // sous-tâche (le serveur le revérifie).
    const ownChildren = () => screen.view?.subtasks.get(item.id) ?? [];
    const savedParent = [...(screen.view?.subtasks ?? [])].find(([, children]) => children.some((child) => child.id === item.id))?.[0] ?? null;
    let parentChoice = savedParent;
    const parentNote = h('p', { class: 'field__hint' });
    const parentRows = h('div', { class: 'card picker', role: 'radiogroup', 'aria-label': t('liste.fiche.sousTacheDe') });
    // Tâches principales possibles : celles de premier niveau de la liste
    // (pas elle-même), à faire d'abord, par ordre alphabétique
    const parentChoices = () => [...(screen.view?.groups.flatMap((group) => group.items) ?? []), ...(screen.view?.done ?? [])]
      .filter((other) => other.id !== item.id)
      .sort((a, b) => Number(a.checked) - Number(b.checked) || compareText(a.name, b.name, { sensitivity: 'base' }));
    function drawParent() {
      const blocked = ownChildren().length
        ? t('liste.fiche.parent.aDesSousTaches', { count: ownChildren().length })
        : repeat && parentChoice === null ? t('liste.fiche.parent.repete') : '';
      parentNote.textContent = blocked;
      parentNote.hidden = !blocked;
      parentRows.hidden = Boolean(blocked);
      if (blocked) return;
      // Un choix ne redessine pas les lignes (le focus reste sur la ligne touchée)
      const rowFor = (id, name) => h('button', {
        class: 'radio-row', type: 'button', role: 'radio', 'aria-checked': 'false', 'data-parent': id ?? '',
        onClick: () => {
          parentChoice = id;
          paintParent();
        },
      }, h('span', { class: 'radio' }), name);
      replace(parentRows, rowFor(null, t('liste.fiche.parent.aucune')), parentChoices().map((other) => rowFor(other.id, other.name)));
      paintParent();
    }
    function paintParent() {
      for (const row of parentRows.querySelectorAll('.radio-row')) {
        const on = row.dataset.parent === (parentChoice ?? '');
        row.classList.toggle('is-on', on);
        row.setAttribute('aria-checked', String(on));
        row.querySelector('.radio').classList.toggle('is-on', on);
        row.querySelector('.icon-end')?.remove();
        if (on) row.append(icon('check', 'icon-end'));
      }
    }
    const parentField = h('div', { class: 'field' }, parentNote, parentRows);
    drawParent();
    const parentSub = tasks ? subpage(t('liste.fiche.sousTacheDe'), 'layers', [parentField]) : null;
    // « Ajouter une sous-tâche » (tâche principale ou ordinaire, à faire) :
    // la feuille d'ajout s'ouvre par-dessus la fiche
    const addSubtaskButton = h('button', { class: 'btn btn--secondary btn--block', type: 'button', onClick: () => openAddSubtask(item) },
      icon('plus', 'icon--sm'), t('liste.sousTaches.ajouter'));
    // Dans une sous-page, son titre dit déjà de quoi il s'agit
    if (tasks) for (const fieldEl of [repeatField, assignField]) fieldEl.querySelector(':scope > .field__label').hidden = true;
    const subRows = tasks ? h('div', { class: 'group sheet-rows' }, subpages.map((entry) => entry.row)) : null;
    // Résumés des lignes (relus en revenant d'une sous-page)
    function drawSummaries() {
      if (!tasks) return;
      const opts = options();
      const names = memberNames(app.data.lists.get(listId));
      const nameOf = (id) => (id === app.user.id ? t('liste.moi') : names.get(id) ?? t('liste.fiche.ancienMembre'));
      const due = !dueDate ? t('liste.fiche.aucuneEcheance') : [dueDateLabel(dueDate), dueTime ? timeLabel(dueTime) : null,
        remindersSummary(reminders) || null].filter(Boolean).join(' · ');
      const turnNow = assignee !== null && assignPeople.includes(assignee) ? assignee : assignPeople[0];
      const who = assignMode === 'all' ? assignPeople.map(nameOf).join(', ') || t('liste.fiche.pour.plusieurs')
        : assignMode === 'turn' ? (turnNow != null ? t('liste.fiche.resume.tour.cetteFois', { names: assignPeople.map(nameOf).join(', '), name: nameOf(turnNow) }) : t('liste.fiche.resume.tour', { names: assignPeople.map(nameOf).join(', ') }))
          : assignee === null ? t('liste.personne') : nameOf(assignee);
      // Sous-tâche : jamais de répétition (ligne cachée)
      const parentName = parentChoice === null ? null : app.data.items.get(parentChoice)?.name ?? t('liste.fiche.resume.tacheSupprimee');
      const parentText = parentName ?? (ownChildren().length ? t('liste.fiche.resume.principale', { count: ownChildren().length }) : t('liste.fiche.resume.aucune'));
      for (const [entry, text, shown] of [[dueSub, due, opts.due], [repeatSub, repeat ? repeatSentence(repeat) : t('liste.fiche.jamais'), opts.due && !(opts.subtasks && parentChoice !== null)], [assignSub, who, opts.assign], [parentSub, parentText, opts.subtasks]]) {
        entry.summary.textContent = text;
        entry.row.setAttribute('aria-label', t('liste.fiche.sousPage.modifier', { title: entry.title, text }));
        entry.row.hidden = !shown;
        // Option désactivée pendant qu'on est dans sa sous-page : retour à la fiche
        if (!shown && currentSub === entry) leaveSub();
      }
      subRows.hidden = subpages.every((entry) => entry.row.hidden);
      addSubtaskButton.hidden = !opts.subtasks || parentChoice !== null || savedParent !== null || Boolean(app.data.items.get(item.id)?.checked);
      drawParent();
    }
    // Dans une sous-page : une seule ligne en haut, « ‹ » et son titre
    // (décision du propriétaire) : l'en-tête de la fiche (titre, corbeille,
    // disquette, croix) et, sur ordinateur, le pied du panneau sont cachés ;
    // on enregistre depuis la fiche. Appui en dehors, Échap, Retour : retour
    // à la fiche (setBack, ui.js).
    const showSheetActions = (shown) => {
      const panel = form.closest('.sheet, .pc-panel');
      for (const part of panel?.querySelectorAll(':scope > .sheet__head, :scope > .pc-panel__head, :scope > .pc-panel__foot') ?? []) part.hidden = !shown;
    };
    function enterSub(entry) {
      currentSub = entry;
      showSheetActions(false);
      form.classList.add('is-sub');
      for (const other of subpages) other.page.classList.toggle('is-current', other === entry);
      form.closest('.sheet, .pc-drawer')?.scrollTo?.(0, 0);
      entry.heading.focus();
    }
    function leaveSub() {
      // D'abord la sous-page « Rappel personnalisé », vers « Échéance »
      if (closeCustom()) return true;
      if (!currentSub) return false;
      const { row } = currentSub;
      currentSub = null;
      form.classList.remove('is-sub');
      showSheetActions(true);
      for (const entry of subpages) entry.page.classList.remove('is-current');
      drawSummaries();
      if (row.isConnected && !row.hidden) row.focus();
      return true;
    }
    redrawSummaries = drawSummaries;
    drawSummaries();
    const classicFields = !classic ? null
      : tasks ? [priorityField, subRows, addSubtaskButton, ...subpages.map((entry) => entry.page)]
        : [priorityField, dueField, timeField, remindField, repeatField, assignField];

    // --- Code-barres (listes de courses, facultatif) : saisi à la main, ou
    // lu par le bouton de scan, à droite du champ : le même viseur que le
    // mode scan (caméra en direct, screens/viewfinder.js, 14 décembre 2026),
    // avec en secours une photo (sélecteur d'images du téléphone, même
    // lecteur). Une petite croix dans le champ le vide, sans y mettre le
    // curseur. Vérifié à l'enregistrement ; vide = pas de code.
    const shopping = isShoppingList(screen.view?.list);
    const eanInput = h('input', { class: 'input', type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '20', enterkeyhint: 'done', value: item.ean ?? '' });
    // Croix « Effacer » dans le champ, visible seulement s'il contient quelque chose
    const eanClear = iconButton('close', t('liste.fiche.codeBarres.effacer'), () => {
      eanInput.value = '';
      drawEan();
    });
    let closeEanScan = () => {}; // feuille du viseur ouverte, à fermer
    const eanPicker = createImagePicker((file) => {
      closeEanScan();
      readEan(file);
    }, { title: t('liste.fiche.codeBarres.scanner') });
    const eanScan = h('button', { class: 'btn btn--secondary btn--icon', type: 'button', 'aria-label': t('liste.fiche.codeBarres.scanner'), onClick: openEanScan }, icon('barcode'));
    // Le lecteur se prépare pendant l'ouverture de la caméra (barcode.js)
    eanScan.addEventListener('click', prepareReader);
    const eanField = field(t('liste.fiche.codeBarres'), h('div', { class: 'field__row' }, h('div', { class: 'input-wrap' }, eanInput, eanClear), eanScan),
      { aside: t('liste.fiche.codeBarres.format') });
    const eanStatus = h('p', { class: 'field__hint', role: 'status', hidden: true });
    // Un autre article de la liste porte déjà ce code : on prévient, sans interdire
    const eanTwin = h('div', { class: 'note', role: 'status', hidden: true }, icon('alert'), h('p'));
    const drawEan = () => {
      eanField.setError(null);
      eanClear.hidden = !eanInput.value;
      const code = normalizeBarcode(eanInput.value);
      const twin = code ? [...app.data.items.values()].find((other) => other.listId === item.listId && other.id !== item.id && other.ean === code) : null;
      eanTwin.hidden = !twin;
      eanTwin.querySelector('p').textContent = twin ? t('liste.fiche.codeBarres.double', { name: twin.name }) : '';
    };
    eanInput.addEventListener('input', drawEan);
    // Feuille « Scanner un code-barres », par-dessus la fiche : le viseur et
    // « Utiliser une photo à la place » ; le code lu remplit le champ
    // (on le tape directement dans le champ de la fiche)
    function openEanScan() {
      const body = h('div', { class: 'stack' });
      let stopCamera = () => {};
      const photo = (attrs, ...content) => {
        const el = eanPicker.button(attrs, ...content);
        el.addEventListener('click', () => stopCamera());
        return el;
      };
      const scanSheet = openSheet({
        title: t('liste.fiche.codeBarres.scanner'),
        content: body,
        scroll: true,
        size: 'sm',
        onClose: () => {
          stopCamera();
          closeEanScan = () => {};
        },
      });
      scanSheet.panel.classList.add('sheet--scan'); // pas de liseré de focus (kit 16.83)
      closeEanScan = () => scanSheet.close();
      const viewfinder = createViewfinder({
        onCode: (code) => {
          scanSheet.close();
          eanInput.value = code;
          drawEan();
        },
        // Caméra impossible : message et photo
        onProblem: (reason) => {
          const texts = {
            refused: t('scan.camera.refusee'),
            none: t('scan.camera.absente'),
            busy: t('scan.camera.occupee'),
            unavailable: t('scan.camera.indisponible'),
            reader: t('liste.fiche.codeBarres.indisponible'),
          };
          replace(body,
            h('div', { class: `note${reason === 'none' ? '' : ' note--danger'}`, role: 'status' }, icon(reason === 'none' ? 'camera' : 'alert'), h('p', {}, texts[reason] ?? texts.unavailable)),
            photo({ class: 'btn btn--primary btn--block' }, icon('camera', 'icon--sm'), t('scan.photo.bouton')));
        },
      });
      replace(body, viewfinder.element, photo({ class: 'scan-link' }, t('scan.photo.lien')));
      stopCamera = viewfinder.stop;
      viewfinder.start();
    }

    // Photo prise ou choisie : le code lu remplit le champ
    async function readEan(file) {
      eanField.setError(null);
      eanStatus.textContent = t('liste.fiche.codeBarres.lecture');
      eanStatus.hidden = false;
      eanScan.disabled = true;
      let message = null;
      try {
        const code = await readBarcode(file);
        if (code) eanInput.value = code;
        else message = t('liste.fiche.codeBarres.nonLu');
      } catch (err) {
        message = err instanceof ImageUnreadable
          ? t('liste.fiche.codeBarres.illisible')
          : t('liste.fiche.codeBarres.indisponible');
      }
      eanStatus.hidden = true;
      eanScan.disabled = false;
      drawEan();
      if (message) eanField.setError(message);
    }
    drawEan();
    const eanFields = shopping ? h('div', { class: 'stack stack--sm' },
      eanField.field, eanStatus, eanTwin, eanPicker.input) : null;

    // --- Photo (facultative) : envoyée ou retirée tout de suite, sans
    // attendre « Enregistrer ». Hors ligne, elle passe par la file d'attente
    // (actions.js) et part au retour du réseau.
    let current = item; // dernier état connu de l'article (photoAt)
    let busy = false;
    let gone = false; // article supprimé ailleurs pendant que la feuille est ouverte
    const photoArea = h('div');
    const photoNote = h('p', { class: 'field__hint', role: 'status', hidden: true });
    // Un seul bouton : le sélecteur d'images du téléphone (son menu propose
    // l'appareil photo ou la photothèque). La photo reste facultative.
    const photoPicker = createImagePicker((file) => sendPhoto(file), { title: byKind(kind, { shopping: t('liste.photo.titre.courses'), tasks: t('liste.photo.titre.taches'), wishes: t('liste.photo.titre.envies') }) });

    const drawPhoto = () => {
      const button = (classes, iconName, text, label, onClick) => h('button', {
        class: `btn ${classes}`, type: 'button', 'aria-label': label, disabled: busy || gone, onClick,
      }, icon(iconName, 'icon--sm'), text);
      const pick = (classes, text) => photoPicker.button({ class: `btn ${classes}`, 'aria-label': text, disabled: busy || gone }, icon('camera', 'icon--sm'), text);
      if (actions.hasPhoto(current)) {
        replace(photoArea, h('div', { class: 'photo-block' },
          h('button', { class: 'photo-block__thumb', type: 'button', 'aria-label': t('liste.photo.agrandir', { name: current.name }), onClick: () => showPhoto(current) },
            h('img', { class: 'photo', src: actions.photoSrc(current), alt: '' })),
          h('div', { class: 'photo-block__actions' },
            pick('btn--secondary btn--sm', t('liste.photo.changer')),
            button('btn--danger-outline btn--sm', 'trash', t('liste.retirer'), t('liste.photo.retirer'), removePhoto))));
      } else {
        replace(photoArea, pick('btn--secondary btn--block', t('liste.photo.ajouter')));
      }
      photoNote.textContent = busy ? t('liste.photo.preparation') : current.localPhoto ? t('liste.photo.enAttente') : '';
      photoNote.hidden = !photoNote.textContent;
    };

    // Photo prise ou choisie : réduite ici, puis mise en file d'attente (elle
    // part tout de suite avec du réseau, sinon dès son retour)
    async function sendPhoto(file) {
      if (!editable()) return;
      error.show('');
      busy = true;
      drawPhoto();
      try {
        await actions.setPhoto(current, await shrinkPhoto(file));
        current = app.data.items.get(item.id) ?? current;
      } catch (err) {
        error.show(err instanceof PhotoError ? err.message : errorMessage(err));
      }
      busy = false;
      drawPhoto();
    }

    async function removePhoto() {
      const ok = await confirmDialog({ title: t('liste.photo.retirer.question'), text: t('liste.photo.retirer.texte'), confirmLabel: t('liste.retirer') });
      if (!ok || !editable()) return;
      await actions.removePhoto(current);
      current = app.data.items.get(item.id) ?? current;
      drawPhoto();
    }
    drawPhoto();

    // Quelqu'un d'autre modifie ou supprime cet article pendant que la
    // feuille est ouverte (temps réel) : ce qui a été tapé est gardé, un
    // bandeau prévient. À l'enregistrement, seuls les champs changés ici sont
    // envoyés. Article supprimé : on ne peut plus que fermer la feuille.
    // (Comparaison sur le contenu de l'article : nom, quantité, note, rayon,
    // magasin. Ma propre photo, ou la version renvoyée par le serveur après
    // mon envoi, ne déclenchent pas d'avertissement.)
    const conflictText = h('span');
    const conflict = h('div', { class: 'note', role: 'status', hidden: true }, icon('alert'), conflictText);
    const contentOf = (it) => JSON.stringify([it.name, it.quantity, it.note, it.aisleId ?? null, it.storeId ?? null, it.priority ?? 'normal', it.dueDate ?? null, it.ean ?? null, it.link ?? null, it.priceCents ?? null, it.repeat ?? null, it.assignedTo ?? null, modeOf(it), peopleOf(it), it.dueTime ?? null, it.reminders ?? []]);
    let seen = contentOf(item);
    let mine = false; // vrai pendant mes propres enregistrements
    const stopWatching = onDataChange(() => {
      reservation?.paint(); // réservation faite ou libérée (proches seulement)
      showOptions(); // réglage de la liste changé par le propriétaire
      drawRepeat(); // « Passer cette fois » suit la tâche enregistrée
      drawAssign(); // personnes de la liste (partage changé)
      if (mine) return;
      const latest = app.data.items.get(item.id);
      if (!latest) {
        if (gone) return;
        gone = true;
        conflictText.textContent = byKind(kind, { shopping: t('liste.fiche.conflit.supprime.courses'), tasks: t('liste.fiche.conflit.supprime.taches'), wishes: t('liste.fiche.conflit.supprime.envies') });
      } else {
        const changedElsewhere = gone || contentOf(latest) !== seen;
        gone = false;
        current = latest;
        seen = contentOf(latest);
        drawPhoto();
        if (!changedElsewhere) return;
        conflictText.textContent = byKind(kind, { shopping: t('liste.fiche.conflit.modifie.courses'), tasks: t('liste.fiche.conflit.modifie.taches'), wishes: t('liste.fiche.conflit.modifie.envies') });
      }
      conflict.hidden = false;
      save.disabled = gone;
      remove.disabled = gone;
      drawPhoto();
    });

    // En-tête de la fiche (à droite du titre) : poubelle, un espace,
    // disquette « Enregistrer » (bouton plein, action principale), puis la
    // croix. La poubelle n'est jamais à côté de la croix. La disquette est
    // reliée au formulaire (attribut form) : Entrée dans un champ enregistre
    // toujours.
    const formId = `fiche-${item.id}`;
    // Ordinateur (tiroir, maquette pc-A 06) : boutons écrits au pied
    // (Supprimer, Annuler, Enregistrer), formulaire sur deux colonnes
    // (quantité et rayon côte à côte), « Modifications non enregistrées »
    // et une confirmation avant de fermer sans enregistrer
    const pc = onPc();
    const remove = pc
      ? h('button', { class: 'btn btn--danger-outline', type: 'button' }, icon('trash', 'icon--sm'), t('liste.supprimer'))
      : iconButton('trash', byKind(kind, { shopping: t('liste.fiche.supprimer.courses'), tasks: t('liste.fiche.supprimer.taches'), wishes: t('liste.fiche.supprimer.envies') }), null, 'icon-btn--danger sheet__delete');
    const save = pc
      ? h('button', { class: 'btn btn--primary', type: 'submit', form: formId, 'aria-keyshortcuts': 'Control+Enter' }, t('liste.enregistrer'), keycap(t('liste.fiche.touche.ctrl')), keycap('↵'))
      : h('button', { class: 'icon-btn icon-btn--primary', type: 'submit', form: formId, 'aria-label': t('liste.enregistrer') }, icon('disquette'));
    const half = (el) => {
      if (pc) el.classList.add('pc-half');
      return el;
    };
    const dirtyNote = h('p', { class: 'pc-meta' }, t('liste.fiche.nonEnregistre'));
    dirtyNote.hidden = true;
    const form = h('form', { class: pc ? 'pc-form' : 'stack', id: formId, novalidate: true },
      conflict,
      nameField.field,
      wishes ? [linkField.field, linkButton(item.link), priceField.field]
        // Liste de tâches : pas de quantité (gardée seulement si une avait été saisie)
        : tasks && !item.quantity ? null
          : half(field(t('liste.fiche.quantite'), quantity, { aside: t('liste.fiche.quantite.exemple') }).field),
      // Ordinateur : le rayon (ou le magasin) juste à côté de la quantité
      pc && isShopping ? half(h('div', { class: 'field' }, h('span', { class: 'field__label', id: 'aisle-label' }, t('liste.rayon')), aisleButton)) : null,
      pc && multi ? half(h('div', { class: 'field' }, h('span', { class: 'field__label', id: 'store-label' }, t('liste.magasin')), storeButton)) : null,
      field(t('liste.fiche.note'), note).field,
      classicFields,
      eanFields,
      h('div', { class: 'field' }, h('span', { class: 'field__label' }, t('liste.fiche.photo')), photoArea, photoNote, photoPicker.input),
      !pc && isShopping ? h('div', { class: 'field' }, h('span', { class: 'field__label', id: 'aisle-label' }, t('liste.rayon')), aisleButton) : null,
      !pc && multi ? h('div', { class: 'field' }, h('span', { class: 'field__label', id: 'store-label' }, t('liste.magasin')), storeButton) : null,
      reservation?.el,
      error.note,
      pc ? dirtyNote : null);
    if (isShopping) aisleButton.setAttribute('aria-labelledby', 'aisle-label');

    // Ce qui est tapé ou choisi (hors photo, envoyée tout de suite) : sert à
    // savoir s'il reste des modifications non enregistrées (ordinateur)
    function snapshot() {
      return JSON.stringify([name.value, quantity.value, note.value, linkInput.value, priceInput.value, eanInput.value, aisleId ?? null, storeId ?? null, priority, dueDate, repeat, assignee, assignMode, assignPeople, dueTime, reminders, parentChoice]);
    }
    let initialSnapshot = snapshot();
    const dirty = () => snapshot() !== initialSnapshot;
    if (pc) {
      const paintDirty = () => setTimeout(() => {
        dirtyNote.hidden = !dirty();
      }, 0);
      form.addEventListener('input', paintDirty);
      form.addEventListener('click', paintDirty);
    }

    const sheet = openSheet({
      title: byKind(kind, { shopping: t('liste.fiche.titre.courses'), tasks: t('liste.fiche.titre.taches'), wishes: t('liste.fiche.titre.envies') }),
      content: form,
      tools: pc ? null : [remove, save],
      scroll: true,
      pc: 'drawer',
      footer: pc ? [remove, h('span', { class: 'grow' }), h('button', { class: 'btn btn--secondary', type: 'button', onClick: () => sheet.close() }, t('liste.fiche.annuler')), save] : null,
      // Ordinateur : fermer sans enregistrer demande confirmation (rien ne se perd par erreur)
      beforeClose: pc ? async () => !dirty() || confirmDialog({
        title: t('liste.fiche.abandonner.question'),
        text: t('liste.fiche.abandonner.texte'),
        confirmLabel: t('liste.fiche.abandonner'),
        cancelLabel: t('liste.fiche.continuer'),
        focusCancel: true,
      }) : null,
      onClose: () => {
        stopWatching();
        reservation?.dispose();
      },
    });
    // Échap et le geste Retour : d'abord la sous-page ouverte, s'il y en a une
    sheet.setBack(() => leaveSub());

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!editable()) {
        sheet.forceClose();
        return;
      }
      const newName = name.value.replace(/\s+/g, ' ').trim();
      nameField.setError(newName ? null : t('liste.fiche.erreur.nom'));
      // Code-barres : vide = pas de code ; sinon vérifié (clé de contrôle) et
      // gardé sous sa forme normalisée (un UPC-A devient un EAN-13)
      const typedEan = eanInput.value.trim();
      const newEan = typedEan ? normalizeBarcode(typedEan) : null;
      if (shopping) eanField.setError(typedEan && !newEan ? t('liste.fiche.erreur.codeBarres') : null);
      // Souhait : lien (http ou https) et prix (euros -> centimes), vérifiés ici
      // et de nouveau par le serveur
      const typedLink = linkInput.value.trim();
      const newLink = typedLink ? cleanLink(typedLink) : null;
      const newPrice = parsePrice(priceInput.value);
      if (wishes) {
        linkField.setError(typedLink && !newLink ? t('liste.fiche.erreur.lien') : null);
        priceField.setError(Number.isNaN(newPrice) ? t('liste.fiche.erreur.prix') : null);
      }
      if (!newName || (shopping && typedEan && !newEan) || (wishes && ((typedLink && !newLink) || Number.isNaN(newPrice)))) return;
      const changes = {};
      if (newName !== item.name) changes.name = newName;
      if (!wishes && quantity.value.trim() !== item.quantity) changes.quantity = quantity.value.trim();
      if (wishes && newLink !== (item.link ?? null)) changes.link = newLink;
      if (wishes && newPrice !== (item.priceCents ?? null)) changes.priceCents = newPrice;
      if (note.value.trim() !== item.note) changes.note = note.value.trim();
      if (isShopping && aisleId !== item.aisleId) changes.aisleId = aisleId;
      if (multi && storeId !== (item.storeId ?? null)) changes.storeId = storeId;
      // Priorité et échéance : seulement si elles sont activées à cet instant
      const enabled = options();
      if (enabled.priority && priority !== (item.priority ?? 'normal')) changes.priority = priority;
      if (enabled.due && dueDate !== savedDue) changes.dueDate = dueDate; // null : échéance effacée
      if (enabled.due && repeat !== savedRepeat) changes.repeat = repeat; // null : ne se répète plus
      // Attribution : une personne (null : à personne), plusieurs, ou chacun
      // son tour (au moins deux personnes ; assign.js)
      if (enabled.assign && assignMode !== 'one' && assignPeople.length < 2) {
        toast(t('liste.fiche.erreur.deuxPersonnes'));
        return;
      }
      const turnNow = assignMode === 'turn' ? (assignee !== null && assignPeople.includes(assignee) ? assignee : assignPeople[0]) : null;
      const wantedAssign = assignMode === 'one' ? [assignee, 'one', []] : assignMode === 'all' ? [null, 'all', assignPeople] : [turnNow, 'turn', assignPeople];
      if (enabled.assign && JSON.stringify(wantedAssign) !== savedAssign) {
        changes.assignMode = assignMode;
        if (assignMode === 'one') changes.assignedTo = assignee;
        else changes.assignPeople = [...assignPeople];
        if (assignMode === 'turn') changes.assignedTo = turnNow;
      }
      if (enabled.due && dueTime !== savedDueTime) changes.dueTime = dueTime; // null : sans heure
      // Rappels : vérifiés (la même règle que le serveur), rangés du plus tôt
      // au plus tard ; [] : aucun rappel
      if (enabled.due) {
        const checked = cleanReminders(dueDate ? reminders : [], { hasTime: Boolean(dueTime), time: dueTime });
        if (checked.error) {
          toast(t(checked.error));
          return;
        }
        if (JSON.stringify(checked.rules) !== savedReminders) changes.reminders = checked.rules;
      }
      if (shopping && newEan !== (item.ean ?? null)) changes.ean = newEan; // null : code effacé
      // Sous-tâche de… (null : redevient une tâche principale ou ordinaire)
      if (enabled.subtasks && parentChoice !== savedParent) {
        if (parentChoice !== null && repeat) {
          toast(t('liste.fiche.erreur.sousTacheRepete'));
          return;
        }
        changes.parentId = parentChoice;
      }
      if (!Object.keys(changes).length) {
        sheet.forceClose();
        return;
      }
      // Ma propre modification (pas d'avertissement) : copie locale tout de
      // suite, puis envoi (file d'attente). Historique mis à jour par actions.js.
      mine = true;
      // Ctrl+Z (ordinateur) : valeurs d'avant, pour les seuls champs changés
      const latest = app.data.items.get(item.id) ?? item;
      recordUndo(listId, { kind: 'update', itemId: item.id, name: item.name, before: beforeOf(latest, changes), after: changes });
      await actions.updateItem(item, changes);
      sheet.forceClose();
    });

    remove.addEventListener('click', async () => {
      mine = true;
      sheet.forceClose();
      await deleteWithUndo(item);
    });
  }

  // --- Fiche à consulter (liste en lecture seule) ---
  // Les mêmes informations que la fiche « Modifier », en texte : aucun champ
  // à remplir, aucun bouton qui écrit ; la photo s'agrandit d'un appui. Elle
  // suit les changements faits par les autres et se ferme si l'article est
  // supprimé.
  function openItemView(item) {
    const words = itemWords(screen.view?.list);
    const kind = wordKind(screen.view?.list); // phrases entières de cette sorte de liste (byKind)
    const body = h('div', { class: 'stack' });
    const wishes = isWishList(screen.view?.list);
    const reservation = wishes ? reservationBlock(item) : null;
    const value = (label, text) => h('div', { class: 'field' }, h('span', { class: 'field__label' }, label), h('p', { class: 'field__value' }, text));
    const paint = (it) => {
      const multi = Boolean(screen.view?.multi);
      const shopping = isShoppingList(screen.view?.list);
      const options = listOptions(app.data.lists.get(listId)); // seulement ce qui est activé
      replace(body,
        h('div', { class: 'note' }, icon('eye'), h('p', {}, byKind(kind, { shopping: t('liste.detail.lectureSeule.courses'), tasks: t('liste.detail.lectureSeule.taches'), wishes: t('liste.detail.lectureSeule.envies') }))),
        value(capitalized(words.one), it.name),
        it.quantity && !wishes ? value(t('liste.fiche.quantite'), it.quantity) : null,
        wishes && Number.isInteger(it.priceCents) ? value(t('liste.detail.prix'), formatPrice(it.priceCents)) : null,
        wishes ? linkButton(it.link) : null,
        it.note ? value(t('liste.detail.note'), it.note) : null,
        options.priority ? value(t('liste.fiche.priorite'), PRIORITY_LABELS[it.priority ?? 'normal'] ?? t('liste.fiche.priorite.normale')) : null,
        options.due ? value(t('liste.fiche.echeance'), it.dueDate ? (it.dueTime ? t('liste.detail.echeance.heure', { date: dueDateLabel(it.dueDate), time: timeLabel(it.dueTime) }) : dueDateLabel(it.dueDate)) : t('liste.fiche.aucuneEcheance')) : null,
        // Rappels : propres à cette tâche, jamais sur la page publique
        options.due && it.dueDate && it.reminders?.length ? value(t(it.reminders.length > 1 ? 'rappels.champ.deux' : 'rappels.champ.un'),
          formatList(it.reminders.map((rule, i) => reminderLabel(rule, { short: i > 0 })))) : null,
        options.due && it.dueDate && it.repeat ? value(t('liste.fiche.repete'), repeatSentence(it.repeat)) : null,
        // Jamais sur la page publique (prénoms de la famille) : voir public-sheet
        options.assign ? value(t('liste.fiche.pour'), assignText(it)) : null,
        // Sous-tâche : le nom de sa tâche principale
        options.subtasks && parentOf(it, app.data.items) ? value(t('liste.fiche.sousTacheDe'), parentOf(it, app.data.items).name) : null,
        shopping && it.ean ? value(t('liste.fiche.codeBarres'), it.ean) : null,
        actions.hasPhoto(it) ? h('div', { class: 'field' }, h('span', { class: 'field__label' }, t('liste.detail.photo')),
          h('div', { class: 'photo-block' },
            h('button', { class: 'photo-block__thumb', type: 'button', 'aria-label': t('liste.photo.agrandir', { name: it.name }), onClick: () => showPhoto(it) },
              h('img', { class: 'photo', src: actions.photoSrc(it), alt: '' })))) : null,
        shopping && !multi ? value(t('liste.rayon'), app.data.aisles.find((a) => a.id === it.aisleId)?.name ?? t('liste.sansRayon')) : null,
        multi ? value(t('liste.magasin'), storeName(it.storeId) ?? t('liste.sansMagasin')) : null,
        reservation?.el);
      reservation?.paint();
    };
    paint(item);
    let stopWatching = () => {};
    const sheet = openSheet({
      title: byKind(kind, { shopping: t('liste.detail.titre.courses'), tasks: t('liste.detail.titre.taches'), wishes: t('liste.detail.titre.envies') }),
      content: body,
      scroll: true,
      pc: 'drawer', // ordinateur : tiroir à droite, comme la fiche à modifier
      onClose: () => {
        stopWatching();
        reservation?.dispose();
      },
    });
    stopWatching = onDataChange(() => {
      const latest = app.data.items.get(item.id);
      if (latest) paint(latest);
      else sheet.close();
    });
  }

  // Feuille de choix du rayon (article-2). Renvoie l'id du rayon choisi,
  // null pour « Sans rayon », ou undefined si la feuille est fermée.
  // Seuls les rayons proposés à cette liste (actifs, communs ou de son
  // magasin, public/js/aisles.js).
  // keep : rayon actuel, gardé dans la liste même s'il a été désactivé.
  function pickAisle({ title, sub, current, keep = null, confirmLabel }) {
    const aisles = offeredAislesFor(app.data, screen.view.list);
    if (keep !== null && !aisles.some((a) => a.id === keep)) {
      const old = app.data.aisles.find((a) => a.id === keep);
      if (old) aisles.unshift(old);
    }
    const choices = [...aisles.map((a) => ({ id: a.id, name: a.name })), { id: null, name: t('liste.sansRayon') }];
    return pickChoice({ title, sub, current, confirmLabel, choices, label: t('liste.rayon'), create: { kind: 'aisle', text: t('liste.choix.nouveauRayon') } });
  }

  // Feuille de choix du magasin d'un article dans une liste « multi »
  // (article-photo-4) : les magasins regroupés et actifs, puis « Sans
  // magasin ». keep : magasin actuel, gardé dans la liste même s'il a été
  // désactivé ou retiré du regroupement. Mêmes valeurs renvoyées que pickAisle.
  function pickStore({ title, sub, current, keep = null, confirmLabel }) {
    const stores = storeChoices(app.data, screen.view.list);
    if (keep !== null && !stores.some((s) => s.id === keep)) {
      const old = app.data.stores.find((s) => s.id === keep);
      if (old) stores.unshift(old);
    }
    const choices = [...stores.map((s) => ({ id: s.id, name: s.name })), { id: null, name: t('liste.sansMagasin') }];
    return pickChoice({ title, sub, current, confirmLabel, choices, label: t('liste.magasin'), create: { kind: 'store', text: t('liste.choix.nouveauMagasin') } });
  }

  // Feuille de choix unique (lignes radio + bouton de confirmation)
  // create : { kind: 'aisle' | 'store', text } ajoute une dernière ligne
  // « Nouveau rayon… » / « Nouveau magasin… » (create-reference.js) : le nouvel
  // élément est ajouté aux choix et sélectionné ; il reste à confirmer.
  function pickChoice({ title, sub, current, confirmLabel, choices, label, create = null }) {
    return new Promise((resolve) => {
      let selected = current === undefined ? undefined : current;
      let result;
      const confirm = h('button', { class: 'btn btn--primary btn--block', type: 'button', disabled: selected === undefined }, confirmLabel);
      const makeRow = (choice) => {
        const row = h('button', { class: 'radio-row', type: 'button', role: 'radio', 'aria-checked': 'false' }, h('span', { class: 'radio' }), choice.name);
        row.addEventListener('click', () => {
          selected = choice.id;
          paint();
        });
        row.dataset.id = String(choice.id);
        return row;
      };
      const rows = choices.map(makeRow);
      const paint = () => {
        for (const row of rows) {
          const on = row.dataset.id === String(selected);
          row.classList.toggle('is-on', on);
          row.setAttribute('aria-checked', String(on));
          row.querySelector('.radio').classList.toggle('is-on', on);
          row.querySelector('.icon-end')?.remove();
          if (on) row.append(icon('check', 'icon-end'));
        }
        confirm.disabled = selected === undefined;
      };
      paint();
      const group = h('div', { role: 'radiogroup', 'aria-label': label }, rows);
      // Dernière ligne : créer l'élément qui manque (en ligne), puis le choisir
      const addRow = create ? h('button', { class: 'radio-row picker__new', type: 'button', onClick: async () => {
        const made = await openCreateReference(create.kind, { listId });
        if (!made) return;
        let row = rows.find((r) => r.dataset.id === String(made.id));
        if (!row) {
          row = makeRow(made);
          const none = rows.find((r) => r.dataset.id === 'null'); // « Sans rayon » reste en dernier
          group.insertBefore(row, none ?? null);
          rows.splice(none ? rows.indexOf(none) : rows.length, 0, row);
        }
        selected = made.id;
        paint();
        row.scrollIntoView({ block: 'nearest' });
      } }, icon('plus'), create.text) : null;
      const sheet = openSheet({
        title,
        sub,
        content: [h('div', { class: 'card picker' }, group, addRow), confirm],
        onClose: () => resolve(result),
      });
      confirm.addEventListener('click', () => {
        result = selected;
        sheet.close();
      });
    });
  }

  // « Ranger les articles » (tidy-aisles.js) : après un changement de
  // magasin fait sur cet appareil, les articles qui ont perdu leur rayon,
  // chacun avec son choix de rayon (ceux du nouveau magasin, puis « Sans
  // rayon »). Chaque choix est enregistré aussitôt, comme depuis la fiche
  // (opération item.update, hors ligne compris) ; « Terminé » ou la croix
  // referment la feuille, le reste se range plus tard depuis chaque fiche.
  function openTidySheet(itemIds) {
    const items = itemIds.map((id) => app.data.items.get(id)).filter((item) => item && item.listId === listId && (item.aisleId ?? null) === null);
    if (!items.length) return;
    const storeLabel = screen.view.list.store?.name;
    const rows = items.map((item) => {
      const label = h('span');
      const show = () => {
        const latest = app.data.items.get(item.id);
        label.textContent = app.data.aisles.find((a) => a.id === latest?.aisleId)?.name ?? t('liste.sansRayon');
      };
      show();
      const labelId = `ranger-${item.id}`;
      const button = h('button', {
        class: 'input input--select',
        type: 'button',
        'aria-labelledby': labelId,
        onClick: async () => {
          const latest = app.data.items.get(item.id);
          if (!latest || !editable()) return;
          const chosen = await pickAisle({ title: t('liste.ranger.rayonDe', { name: latest.name }), current: latest.aisleId ?? null, keep: latest.aisleId ?? null, confirmLabel: t('liste.choisir') });
          const now = app.data.items.get(item.id);
          if (chosen === undefined || !now || chosen === (now.aisleId ?? null)) return;
          await actions.updateItem(now, { aisleId: chosen });
          show();
        },
      }, label, icon('chev-d'));
      return h('div', { class: 'field' }, h('span', { class: 'field__label', id: labelId }, item.name), button);
    });
    const sheet = openSheet({
      title: t('liste.ranger.titre'),
      sub: storeLabel ? t('liste.ranger.texte.magasin', { count: items.length, store: storeLabel }) : t('liste.ranger.texte.sansMagasin', { count: items.length }),
      content: [h('div', { class: 'stack' }, rows),
        h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => sheet.close() }, t('liste.ranger.termine'))],
      scroll: true,
    });
  }

  // Nom d'un magasin (null si inconnu)
  function storeName(id) {
    return id === null || id === undefined ? null : app.data.stores.find((store) => store.id === id)?.name ?? null;
  }

  return { openItemSheet, openItemView, pickAisle, pickStore, openTidySheet, storeName };
}
