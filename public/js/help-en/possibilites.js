// Guide de Listo en anglais : chapitre « Les possibilités » (voir public/js/help-content.js).
export default {
  id: 'possibilites',
  title: "What you can do",
  blocks: ["What Listo offers today, by topic. Each point links to the section that explains it."],
  sections: [
    {
      id: 'p-partage',
      title: "Lists shared live",
      blocks: [{ ul: [
        "A list can be shared with other accounts, each with their own permission: “Can edit” or “Read only” ([[partager]]).",
        "Changes reach the other phones within a few seconds. Checked items move to the bottom, crossed out.",
        "What's new: Listo shows what the others have added or changed since your last visit ([[nouveautes]]).",
        "Notifications: changes (by others), reservations, sharing, the due-date summary and reminders, on the Notifications page (the bell on Home) and, if you want, on your phone or your computer ([[notifications]]).",
        "An icon of your choice for each list, and a count of what's left on each card, each group and at the top of each list ([[tri]]).",
        "Three account roles: Admin, User and Guest. A guest is discreet (only the Admin sees them); the Admin chooses, account by account, which features each person may use ([[roles-comptes]]).",
      ] }],
    },
    {
      id: 'p-courses',
      title: "Shopping: aisles and stores",
      blocks: [{ ul: [
        "Items sorted by aisle; Listo remembers the usual aisle of each item, suggests names you've already typed and “Often added” items ([[ajouter]]).",
        "“Multi” store: a trip to several shops, where each item has its store instead of an aisle ([[creer]]).",
        "An aisle is used in every store (“All stores”), or in a single one: each list offers the aisles of its store and those of all stores.",
        "Anyone can create a missing store or aisle; the Admin manages them ([[role-admin]]).",
      ] }],
    },
    {
      id: 'p-taches',
      title: "Tasks: priority, due date, time, reminders, repeat, assignment",
      blocks: [{ ul: [
        "Priority (low, normal, high) and due date, enabled list by list ([[modifier]]).",
        "A time, and up to two reminders chosen task by task, from a single list of choices or “Custom…” ([[heure]]).",
        "Tasks that repeat: every N days, weeks (on certain days of the week), months or years ([[repeter]]).",
        "Assign a task to a person on the list, and see “Mine” ([[attribuer]]).",
        "Put subtasks under a main task ([[sous-taches]]).",
        "Sort by priority or by due date ([[tri]]).",
      ] }],
    },
    {
      id: 'p-envies',
      title: "Wishes: reserving and chipping in",
      blocks: [{ ul: [
        "For yourself, for another account or for someone without an account; link, approximate price, priority and photo ([[envies]]).",
        "The people close to the recipient reserve a wish, possibly several of them together (chipping in) ([[reserver]]).",
        "The person the list is for never sees the reservations ([[role-beneficiaire]]).",
        "Through the public link, a visitor without an account can also reserve or chip in ([[role-visiteur]]).",
      ] }],
    },
    {
      id: 'p-saisie',
      title: "Quick entry",
      blocks: [{ ul: [
        "Several items at once, separated by commas, semicolons or line breaks ([[plusieurs]]).",
        "Quantity read from the name: ‘6 eggs’ or ‘eggs x6’ ([[quantite]]).",
        "Scan mode: a product's barcode, read by the camera, gives its name ([[scan]]).",
        "A photo of an item ([[photo]]).",
        "Voice dictation, if you enable it: dictate in a list's add bar, or a quick note ([[dictee]]).",
      ] }],
    },
    {
      id: 'p-notes',
      title: "Notes",
      blocks: [{ ul: [
        "Notes in free text, that save themselves, with clickable links, a pin and their own trash ([[notes]]).",
        "Simple formatting in notes: headings, bold, italic, underline, highlight, lists, checkboxes and links, with a bar of buttons above the keyboard ([[notes]]).",
        "A note is shared like a list (“Can edit” or “Read only”), or through a read-only public link ([[notes-partage]]).",
        "A quick note from Home, even offline ([[notes]]).",
        "An AI assistant can read your notes and, if you allow it, create notes or add to them ([[claude-notes]]).",
      ] }],
    },
    {
      id: 'p-projets',
      title: "Projects",
      blocks: [{ ul: [
        "Boards of cards sorted into colored columns (ideas, in progress, done…), disabled at first: each person enables them for themselves in Settings, “Features” ([[projets-activer]]).",
        "Each card has its people, its labels, a due date with a “Done” box, a priority, a formatted description, photos, links, comments and a history ([[projets-carte]], [[projets-commentaires]]).",
        "A project is shared with people on Listo, with four roles: owner, “Can edit”, “Contributor” and “Read only” ([[projets-roles]]).",
        "Two options per project, “Priority” and “Due dates”, enabled or disabled without deleting anything; each person can show a project's dated cards in the “Agenda” ([[projets-colonnes]], [[projets-echeances]]).",
        "What's new and notifications: new cards, assignments, comments, reminders; “Follow” a card ([[projets-notifications]]).",
        "Duplicate a project, its trash and each project's “Deleted cards”, 30 days ([[projets-creer]], [[projets-corbeilles]]).",
        "One column at a time on the phone; the whole board on a computer, with drag and drop and the keyboard ([[projets-ordinateur]]).",
        "An AI assistant can read your projects and, if you allow it, create, move and comment cards in them, or bring over a board from another tool ([[claude-projets]]).",
      ] }],
    },
    {
      id: 'p-agenda',
      title: "Agenda",
      blocks: [{ ul: [
        "A single screen for everything that has a date: your appointments, tasks with a due date and, if you choose, a project's dated cards; in the “List” view or as a month “Calendar” ([[echeances]]).",
        "Appointments tied to no list: times or all day, place, note, repeat (every N days, weeks, months or years), two reminders at most ([[rendez-vous]]).",
        "An appointment is shared with people on Listo (“Edit” or “Read”); what's new, notifications and a 30-day trash, like lists ([[rendez-vous]]).",
        "An “Agenda” tile at the top of Home, with today's appointments; the “Agenda” can be disabled for you alone, without deleting anything ([[echeances]]).",
        "An AI assistant can read your appointments and, if you allow it, create, edit or delete them ([[claude-agenda]]).",
      ] }],
    },
    {
      id: 'p-securite',
      title: "Offline, trash, public link",
      blocks: [{ ul: [
        "Offline: Listo opens and works without a network; changes are sent when the network comes back ([[hors-ligne]]).",
        "Archives: a list you no longer need can be put away, read-only, without deleting it, and unarchived at any time ([[archives]]).",
        "Trash: a deleted list can be restored for 30 days ([[corbeille]]); so can a note ([[notes]]). A single “Trash”, in Settings, with two tabs: “Lists” and “Notes” (and “Projects” when you use them: [[projets-corbeilles]]; “Appointments” for those of the Agenda: [[rendez-vous]]).",
        "Public link: show a list to someone without an account, for a length of time you choose, with a password if needed ([[lien-public]]); a note too ([[notes-partage]]).",
      ] }],
    },
    {
      id: 'p-confort',
      title: "Security and convenience",
      blocks: [{ ul: [
        "Two-factor authentication, with recovery codes ([[double-auth]]).",
        "Automatic backup every night ([[sauvegardes]]).",
        "Light, dark or automatic theme ([[theme]]).",
        "A Home screen your way: tiles hidden, in another order, half or full width, showing what you want (your next appointments, chosen lists…), or no Home screen at all ([[echeances]]).",
        "One Home for the phone and another for the computer, with nothing in common; “A list” tiles, to tick from Home, and “A note” tiles; on a computer, a preview where you drag the tiles, from 1 to 3 columns, with empty spaces ([[echeances]]).",
        "A “+” at the end of the title of the Home tiles to add an appointment, a list, a note or a card right away ([[echeances]]).",
        "Only the features you use: the “Agenda”, notes and projects are enabled or disabled for you alone, without deleting anything ([[echeances]]).",
        "Install it on your phone's home screen, like an app ([[telephone]]).",
        "An AI assistant, for example Claude, can read your lists, notes, projects and agenda and, if you allow it, write to them ([[claude]]).",
      ] }],
    },
  ],
};
