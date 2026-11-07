import { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const HISTORIQUE_KEY = "x_exam_historique";
const ACCESS_TOKEN_KEY = "x_exam_access_token";
const REFRESH_TOKEN_KEY = "x_exam_refresh_token";

const CONSIGNE =
  "Lisez bien avant de faire votre choix car aucune réponse ne peut être ni modifiée ni annulée";

const LETTRES = ["A", "B", "C", "D"];
const CLASSES = ["6e", "5e", "4e", "3e", "2nde", "1ère", "Terminale"];
const CLASSES_LYCEE = ["2nde", "1ère", "Terminale"];

/* ------------------------------------------------------------------ */
/* Utilitaires                                                         */
/* ------------------------------------------------------------------ */

const possede = (objet, cle) =>
  Object.prototype.hasOwnProperty.call(objet, cle);

/**
 * Convertit n'importe quelle valeur en texte affichable.
 * Évite l'affichage de « [object Object] » (erreurs de validation FastAPI,
 * réponses renvoyées sous forme d'objet, etc.).
 */
function texte(valeur) {
  if (valeur === null || valeur === undefined) return "";
  if (typeof valeur === "string") return valeur;
  if (typeof valeur === "number" || typeof valeur === "boolean")
    return String(valeur);
  if (Array.isArray(valeur))
    return valeur.map(texte).filter(Boolean).join(" ; ");
  if (typeof valeur === "object") {
    const champs = [
      "msg",
      "message",
      "detail",
      "texte",
      "text",
      "libelle",
      "label",
      "valeur",
      "value",
    ];
    for (const champ of champs) {
      if (valeur[champ] !== undefined && valeur[champ] !== null) {
        return texte(valeur[champ]);
      }
    }
    try {
      return JSON.stringify(valeur);
    } catch {
      return "";
    }
  }
  return String(valeur);
}

function messageErreur(data, defaut) {
  return texte(data?.detail ?? data?.message) || defaut;
}

/** Correspondance entre les numéros / mots et les lettres de réponse. */
const NUMEROS_VERS_LETTRES = {
  "1": "A",
  UN: "A",
  ONE: "A",
  "2": "B",
  DEUX: "B",
  TWO: "B",
  "3": "C",
  TROIS: "C",
  THREE: "C",
  "4": "D",
  QUATRE: "D",
  FOUR: "D",
};

/** Normalise une réponse en lettre : "A", "B", "C" ou "D". */
function lettre(valeur) {
  let v = valeur;
  if (v && typeof v === "object" && !Array.isArray(v)) {
    v = v.lettre ?? v.option ?? v.reponse ?? v.valeur ?? v.value ?? v.choix;
  }
  const brut = texte(v).trim().toUpperCase();
  if (possede(NUMEROS_VERS_LETTRES, brut)) return NUMEROS_VERS_LETTRES[brut];
  const m = brut.match(/^(?:OPTION[_ ]?)?([A-D])\b/);
  return m ? m[1] : brut;
}

function obtenirPourcentage(res) {
  if (!res) return null;
  if (res.pourcentage !== undefined && res.pourcentage !== null) {
    return Math.round(Number(res.pourcentage));
  }
  if (res.score !== undefined && res.total_questions) {
    return Math.round((res.score / res.total_questions) * 100);
  }
  return null;
}

function couleurScore(p) {
  if (p >= 70) return "var(--ok)";
  if (p >= 50) return "var(--or)";
  return "var(--ko)";
}

/**
 * Associe chaque énoncé à la réponse choisie, à la bonne réponse,
 * au texte des options et à l'explication.
 */
function construireCorrections(items, choix, resultat, cleId) {
  const liste = Array.isArray(resultat?.corrections)
    ? resultat.corrections
    : Array.isArray(resultat?.details)
    ? resultat.details
    : [];

  return items.map((item, i) => {
    const c =
      liste.find(
        (x) =>
          x &&
          [x[cleId], x.id, x.question_id, x.exercice_id].some(
            (v) => v !== undefined && v !== null && String(v) === String(item.id)
          )
      ) ??
      liste[i] ??
      {};

    const choisie = lettre(
      choix[item.id] ?? c.reponse ?? c.reponse_utilisateur
    );
    const bonne = lettre(
      c.bonne_reponse ?? c.reponse_correcte ?? item.bonne_reponse
    );

    return {
      numero: i + 1,
      enonce: texte(item.texte),
      choisie,
      bonne,
      optionChoisie: choisie ? texte(item[`option_${choisie.toLowerCase()}`]) : "",
      optionBonne: bonne ? texte(item[`option_${bonne.toLowerCase()}`]) : "",
      explication: texte(c.explication ?? item.explication),
      juste: bonne ? choisie === bonne : null,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Composants                                                          */
/* ------------------------------------------------------------------ */

function PorteConsigne({ titre, detail, onDemarrer }) {
  const [lu, setLu] = useState(false);

  return (
    <div className="card narrow">
      <p className="eyebrow">Avant de commencer</p>
      <h2 className="h2">{titre}</h2>
      {detail && <p className="muted">{detail}</p>}

      <div className="consigne" role="note">
        <strong>Consigne</strong>
        <p>{CONSIGNE}.</p>
      </div>

      <label className="check">
        <input
          type="checkbox"
          checked={lu}
          onChange={(e) => setLu(e.target.checked)}
        />
        <span>J'ai bien lu</span>
      </label>

      <div className="row gap mt">
        <button className="btn btn-p" disabled={!lu} onClick={onDemarrer}>
          Commencer
        </button>
      </div>
    </div>
  );
}
function Questionnaire({
  items,
  index,
  setIndex,
  choix,
  onChoisir,
  onTerminer,
  enCours,
  erreur,
  entete,
}) {
  const q = items[index];
  if (!q) return null;

  const repondu = possede(choix, q.id);
  const nbRepondues = items.filter((i) => possede(choix, i.id)).length;
  const derniere = index === items.length - 1;

  function terminer() {
    const restantes = items.length - nbRepondues;
    if (
      restantes > 0 &&
      !window.confirm(
        `Il reste ${restantes} question(s) sans réponse. Terminer quand même ?`
      )
    ) {
      return;
    }
    onTerminer();
  }

  return (
    <div className="card">
      <div className="row between">
        <div>{entete}</div>
        <strong className="or">
          Question {index + 1} / {items.length}
        </strong>
      </div>

      <div className="prog" aria-hidden="true">
        <span style={{ width: `${(nbRepondues / items.length) * 100}%` }} />
      </div>
      <p className="muted small">
        {nbRepondues} réponse(s) enregistrée(s) sur {items.length}
      </p>

      {erreur && <div className="alert err">{erreur}</div>}

      <div className="rappel">{CONSIGNE}.</div>

      <p className="enonce">{texte(q.texte)}</p>

      {LETTRES.map((l) => (
        <button
          key={l}
          type="button"
          className={`opt${choix[q.id] === l ? " sel" : ""}`}
          disabled={repondu}
          onClick={() => onChoisir(q.id, l)}
        >
          <span className="lt">{l}</span>
          <span>{texte(q[`option_${l.toLowerCase()}`])}</span>
        </button>
      ))}

      {repondu && (
        <p className="muted small">
          Votre réponse est enregistrée. Elle ne peut plus être modifiée.
        </p>
      )}

      <div className="row between wrap mt">
        <button
          className="btn btn-s"
          disabled={index === 0}
          onClick={() => setIndex((i) => Math.max(0, i - 1))}
        >
          ← Précédent
        </button>

        {!derniere ? (
          <button
            className="btn btn-p"
            onClick={() => setIndex((i) => Math.min(items.length - 1, i + 1))}
          >
            Suivant →
          </button>
        ) : (
          <button className="btn btn-p" disabled={enCours} onClick={terminer}>
            {enCours ? "Correction en cours..." : "Terminer et corriger"}
          </button>
        )}
      </div>
    </div>
  );
}

function Correction({ elements }) {
  return (
    <div className="corrections">
      <h2 className="h2">Correction détaillée</h2>

      {elements.map((c) => (
        <article
          key={c.numero}
          className={`corr ${
            c.juste === true ? "juste" : c.juste === false ? "faux" : ""
          }`}
        >
          <div className="row between wrap">
            <strong>Question {c.numero}</strong>
            {c.juste !== null && (
              <span className={`badge ${c.juste ? "ok" : "ko"}`}>
                {c.juste ? "Bonne réponse" : "Mauvaise réponse"}
              </span>
            )}
          </div>

          <p className="enonce small-enonce">{c.enonce}</p>

          <dl className="dl">
            <dt>Votre réponse</dt>
            <dd>
              {c.choisie ? (
                <>
                  <strong>{c.choisie}</strong>
                  {c.optionChoisie && <> — {c.optionChoisie}</>}
                </>
              ) : (
                <em>Aucune réponse</em>
              )}
            </dd>

            <dt>Bonne réponse</dt>
            <dd>
              {c.bonne ? (
                <>
                  <strong>{c.bonne}</strong>
                  {c.optionBonne && <> — {c.optionBonne}</>}
                </>
              ) : (
                <em>Non communiquée</em>
              )}
            </dd>

            {c.explication && (
              <>
                <dt>Explication</dt>
                <dd>{c.explication}</dd>
              </>
            )}
          </dl>
        </article>
      ))}
    </div>
  );
}

function Score({ resultat }) {
  const p = obtenirPourcentage(resultat);
  return (
    <div className="score-box">
      <div className="score" style={{ color: p !== null ? couleurScore(p) : undefined }}>
        {p !== null ? `${p} %` : "Terminé"}
      </div>
      <div className="row gap center wrap muted">
        {resultat.bonnes_reponses !== undefined && (
          <span>
            Bonnes réponses : <strong>{texte(resultat.bonnes_reponses)}</strong>
          </span>
        )}
        {resultat.mauvaises_reponses !== undefined && (
          <span>
            Mauvaises réponses :{" "}
            <strong>{texte(resultat.mauvaises_reponses)}</strong>
          </span>
        )}
      </div>
    </div>
  );
}

function Champ({ label, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Application                                                         */
/* ------------------------------------------------------------------ */

function App() {
  const [page, setPage] = useState("accueil");

  /* Authentification */
  const [accessToken, setAccessToken] = useState(
    () => localStorage.getItem(ACCESS_TOKEN_KEY) || ""
  );
  const [refreshToken, setRefreshToken] = useState(
    () => localStorage.getItem(REFRESH_TOKEN_KEY) || ""
  );
  const [utilisateur, setUtilisateur] = useState(null);
  const [identifiantConnexion, setIdentifiantConnexion] = useState("");
  const [motDePasseConnexion, setMotDePasseConnexion] = useState("");
  const [connexionEnCours, setConnexionEnCours] = useState(false);
  const [erreurConnexion, setErreurConnexion] = useState("");

  /* Inscription */
  const [identifiantInscription, setIdentifiantInscription] = useState("");
  const [motDePasseInscription, setMotDePasseInscription] = useState("");
  const [confirmationMdp, setConfirmationMdp] = useState("");
  const [inscriptionEnCours, setInscriptionEnCours] = useState(false);
  const [erreurInscription, setErreurInscription] = useState("");
  const [messageInscription, setMessageInscription] = useState("");

  /* Exercices */
  const [classe, setClasse] = useState("");
  const [serie, setSerie] = useState("");
  const [matiere, setMatiere] = useState("");
  const [exercices, setExercices] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState("");
  const [exerciceActuel, setExerciceActuel] = useState(0);
  const [reponses, setReponses] = useState({});
  const [resultat, setResultat] = useState(null);
  const [correctionEnCours, setCorrectionEnCours] = useState(false);
  const [exercicesDemarres, setExercicesDemarres] = useState(false);

  /* Examens */
  const [examens, setExamens] = useState([]);
  const [chargementExamens, setChargementExamens] = useState(false);
  const [erreurExamens, setErreurExamens] = useState("");
  const [rechercheExamen, setRechercheExamen] = useState("");
  const [filtreClasseExamen, setFiltreClasseExamen] = useState("");
  const [examenSelectionne, setExamenSelectionne] = useState(null);
  const [questionsExamen, setQuestionsExamen] = useState([]);
  const [questionExamenActuelle, setQuestionExamenActuelle] = useState(0);
  const [reponsesExamen, setReponsesExamen] = useState({});
  const [chargementQuestionsExamen, setChargementQuestionsExamen] =
    useState(false);
  const [erreurQuestionsExamen, setErreurQuestionsExamen] = useState("");
  const [correctionExamenEnCours, setCorrectionExamenEnCours] = useState(false);
  const [resultatExamen, setResultatExamen] = useState(null);
  const [examenDemarre, setExamenDemarre] = useState(false);

  /* Création d'examen */
  const [titreExamen, setTitreExamen] = useState("");
  const [descriptionExamen, setDescriptionExamen] = useState("");
  const [classeExamen, setClasseExamen] = useState("");
  const [publicExamen, setPublicExamen] = useState(true);
  const [creationExamenEnCours, setCreationExamenEnCours] = useState(false);
  const [erreurCreationExamen, setErreurCreationExamen] = useState("");
  const [examenCree, setExamenCree] = useState(null);

  /* Modification d'examen */
  const [examenEnModification, setExamenEnModification] = useState(null);
  const [titreModif, setTitreModif] = useState("");
  const [descriptionModif, setDescriptionModif] = useState("");
  const [classeModif, setClasseModif] = useState("");
  const [publicModif, setPublicModif] = useState(true);
  const [modificationEnCours, setModificationEnCours] = useState(false);
  const [erreurModification, setErreurModification] = useState("");

  /* Suppression d'examen */
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [erreurSuppression, setErreurSuppression] = useState("");

  /* Ajout de question */
  const [texteQuestion, setTexteQuestion] = useState("");
  const [optionA, setOptionA] = useState("");
  const [optionB, setOptionB] = useState("");
  const [optionC, setOptionC] = useState("");
  const [optionD, setOptionD] = useState("");
  const [bonneReponse, setBonneReponse] = useState("");
  const [explicationQuestion, setExplicationQuestion] = useState("");
  const [ajoutQuestionEnCours, setAjoutQuestionEnCours] = useState(false);
  const [erreurAjoutQuestion, setErreurAjoutQuestion] = useState("");
  const [nbQuestionsAjoutees, setNbQuestionsAjoutees] = useState(0);

  /* Historique */
  const [historique, setHistorique] = useState([]);
  const [filtreHistorique, setFiltreHistorique] = useState("Tous");

  const estLycee = CLASSES_LYCEE.includes(classe);

  /* ---------------------------------------------------------------- */
  /* Historique local                                                  */
  /* ---------------------------------------------------------------- */
  useEffect(() => {
    try {
      const sauvegarde = localStorage.getItem(HISTORIQUE_KEY);
      if (sauvegarde) {
        const donnees = JSON.parse(sauvegarde);
        if (Array.isArray(donnees)) setHistorique(donnees);
      }
    } catch (error) {
      console.error("Impossible de charger l'historique local :", error);
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORIQUE_KEY, JSON.stringify(historique));
    } catch (error) {
      console.error("Impossible de sauvegarder l'historique :", error);
    }
  }, [historique]);

  /* ---------------------------------------------------------------- */
  /* Utilisateur connecté                                              */
  /* ---------------------------------------------------------------- */
  useEffect(() => {
    async function chargerUtilisateur() {
      if (!accessToken) {
        setUtilisateur(null);
        return;
      }
      try {
        const response = await fetch(`${API_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!response.ok) {
          setUtilisateur(null);
          return;
        }
        setUtilisateur(await response.json());
      } catch (error) {
        console.error("Impossible de récupérer l'utilisateur :", error);
      }
    }
    chargerUtilisateur();
  }, [accessToken]);

  async function rafraichirToken() {
    if (!refreshToken) return false;
    try {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!response.ok) return false;

      const data = await response.json();
      const nouvelAccess = data.access_token || "";
      const nouveauRefresh = data.refresh_token || refreshToken;
      if (!nouvelAccess) return false;

      localStorage.setItem(ACCESS_TOKEN_KEY, nouvelAccess);
      localStorage.setItem(REFRESH_TOKEN_KEY, nouveauRefresh);
      setAccessToken(nouvelAccess);
      setRefreshToken(nouveauRefresh);
      return true;
    } catch (error) {
      console.error("Impossible de rafraîchir le token :", error);
      return false;
    }
  }

  async function fetchAuthentifiee(url, options = {}, autoriserRefresh = true) {
    let response = await fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (response.status === 401 && autoriserRefresh && (await rafraichirToken())) {
      const nouveau = localStorage.getItem(ACCESS_TOKEN_KEY) || "";
      response = await fetch(url, {
        ...options,
        headers: {
          ...(options.headers || {}),
          Authorization: `Bearer ${nouveau}`,
        },
      });
    }
    return response;
  }

  /* ---------------------------------------------------------------- */
  /* Connexion / inscription                                           */
  /* ---------------------------------------------------------------- */
  async function connecter() {
    setErreurConnexion("");
    setConnexionEnCours(true);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifiant: identifiantConnexion,
          mot_de_passe: motDePasseConnexion,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          messageErreur(data, "Identifiant ou mot de passe incorrect.")
        );
      }

      const nouvelAccess = data.access_token || "";
      const nouveauRefresh = data.refresh_token || "";

      localStorage.setItem(ACCESS_TOKEN_KEY, nouvelAccess);
      localStorage.setItem(REFRESH_TOKEN_KEY, nouveauRefresh);
      setAccessToken(nouvelAccess);
      setRefreshToken(nouveauRefresh);

      if (data.user) {
        setUtilisateur(data.user);
      } else {
        try {
          const me = await fetch(`${API_URL}/auth/me`, {
            headers: { Authorization: `Bearer ${nouvelAccess}` },
          });
          if (me.ok) setUtilisateur(await me.json());
        } catch (error) {
          console.error(error);
        }
      }

      setIdentifiantConnexion("");
      setMotDePasseConnexion("");
      setPage("accueil");
    } catch (error) {
      console.error(error);
      setErreurConnexion(error.message || "Impossible de se connecter.");
    } finally {
      setConnexionEnCours(false);
    }
  }

  async function inscrire(mode) {
    setErreurInscription("");
    setMessageInscription("");

    const identifiant = identifiantInscription.trim();

    if (!identifiant) {
      setErreurInscription(
        mode === "email"
          ? "Veuillez saisir votre adresse email."
          : "Veuillez saisir votre numéro de téléphone."
      );
      return;
    }
    if (!motDePasseInscription) {
      setErreurInscription("Veuillez saisir un mot de passe.");
      return;
    }
    if (motDePasseInscription !== confirmationMdp) {
      setErreurInscription("Les mots de passe ne correspondent pas.");
      return;
    }

    setInscriptionEnCours(true);

    try {
      const response = await fetch(`${API_URL}/auth/register/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          [mode === "email" ? "email" : "telephone"]: identifiant,
          mot_de_passe: motDePasseInscription,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(messageErreur(data, "Impossible de créer le compte."));
      }

      setMessageInscription(
        "Compte créé avec succès. Vous pouvez maintenant vous connecter."
      );
      setIdentifiantInscription("");
      setMotDePasseInscription("");
      setConfirmationMdp("");
    } catch (error) {
      console.error(error);
      setErreurInscription(error.message || "Impossible de créer le compte.");
    } finally {
      setInscriptionEnCours(false);
    }
  }

  function deconnecter() {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    setAccessToken("");
    setRefreshToken("");
    setUtilisateur(null);

    setExamenCree(null);
    setExamenSelectionne(null);
    setQuestionsExamen([]);
    setReponsesExamen({});
    setResultatExamen(null);
    setExamenDemarre(false);
    setExamenEnModification(null);
    setErreurModification("");
    setErreurSuppression("");

    setPage("accueil");
  }

  /* ---------------------------------------------------------------- */
  /* Exercices                                                         */
  /* ---------------------------------------------------------------- */
  function obtenirMatieres() {
    if (classe === "6e" || classe === "5e") {
      return ["Maths", "SVT", "Histoire-Géographie"];
    }
    if (classe === "4e" || classe === "3e") {
      return ["Maths", "Physique-Chimie", "SVT", "Histoire-Géographie"];
    }
    if (estLycee) {
      if (serie === "scientifique") {
        return [
          "Histoire-Géographie",
          "SVT",
          "Maths",
          "Physique-Chimie",
          "Philosophie",
          "Français",
        ];
      }
      if (serie === "littéraire") {
        return [
          "Français",
          "Maths",
          "Anglais",
          "Allemand",
          "Histoire-Géographie",
          "Philosophie",
        ];
      }
    }
    return [];
  }

  async function chargerExercices() {
    if (!classe || !matiere) {
      setErreur("Choisissez une classe et une matière.");
      return;
    }

    setChargement(true);
    setErreur("");
    setResultat(null);
    setReponses({});
    setExerciceActuel(0);
    setExercicesDemarres(false);

    try {
      let url = `${API_URL}/exercices/classe/${encodeURIComponent(classe)}`;
      if (serie) url += `?serie=${encodeURIComponent(serie)}`;

      const response = await fetch(url);
      if (!response.ok) throw new Error("Réponse invalide du serveur.");

      const data = await response.json();
      const filtres = Array.isArray(data)
        ? data.filter((e) => e.matiere === matiere)
        : [];

      setExercices(filtres);
      if (filtres.length === 0) {
        setErreur("Aucun exercice disponible pour cette sélection.");
      }
    } catch (error) {
      console.error(error);
      setExercices([]);
      setErreur(
        "Impossible de charger les exercices. Vérifiez que le serveur est bien démarré."
      );
    } finally {
      setChargement(false);
    }
  }

  function choisirReponse(exerciceId, reponse) {
    setReponses((ancien) =>
      possede(ancien, exerciceId) ? ancien : { ...ancien, [exerciceId]: reponse }
    );
  }

  async function corrigerExercices() {
    if (exercices.length === 0) return;

    setCorrectionEnCours(true);
    setErreur("");

    try {
      const payload = exercices.map((e) => ({
        exercice_id: e.id,
        reponse: reponses[e.id] || "",
      }));

      const response = await fetch(`${API_URL}/exercices/corriger`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          messageErreur(data, "Impossible de corriger les exercices.")
        );
      }

      setResultat(data);
      setHistorique((ancien) =>
        [
          {
            type: "Exercices",
            date: new Date().toISOString(),
            classe,
            serie,
            matiere,
            resultat: data,
          },
          ...ancien,
        ].slice(0, 50)
      );
    } catch (error) {
      console.error(error);
      setErreur(error.message || "Impossible de corriger les exercices.");
    } finally {
      setCorrectionEnCours(false);
    }
  }

  function ouvrirExercices() {
    setErreur("");
    setResultat(null);
    setExercices([]);
    setReponses({});
    setExerciceActuel(0);
    setExercicesDemarres(false);
    setPage("exercices");
  }

  /* ---------------------------------------------------------------- */
  /* Examens                                                           */
  /* ---------------------------------------------------------------- */
  async function chargerExamens() {
    setChargementExamens(true);
    setErreurExamens("");

    try {
      const response = await fetch(`${API_URL}/examens/`);
      if (!response.ok) throw new Error("Impossible de charger les examens.");
      const data = await response.json();
      setExamens(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Erreur lors du chargement des examens :", error);
      setErreurExamens(error.message || "Impossible de charger les examens.");
    } finally {
      setChargementExamens(false);
    }
  }

  function reinitialiserPassageExamen() {
    setExamenSelectionne(null);
    setQuestionsExamen([]);
    setReponsesExamen({});
    setResultatExamen(null);
    setErreurQuestionsExamen("");
    setQuestionExamenActuelle(0);
    setExamenDemarre(false);
  }

  function ouvrirExamens() {
    setErreurExamens("");
    setRechercheExamen("");
    setFiltreClasseExamen("");
    reinitialiserPassageExamen();
    setPage("examens");
    chargerExamens();
  }

  const examensFiltres = examens.filter((examen) => {
    const recherche = rechercheExamen.trim().toLowerCase();
    const okRecherche =
      !recherche ||
      texte(examen.titre).toLowerCase().includes(recherche) ||
      texte(examen.description).toLowerCase().includes(recherche);
    const okClasse = !filtreClasseExamen || examen.classe === filtreClasseExamen;
    return okRecherche && okClasse;
  });

  function estProprietaireExamen(examen) {
    if (!utilisateur || !examen) return false;

    const utilisateurId = utilisateur.id ?? utilisateur.user_id;
    const createurId =
      examen.createur_id ?? examen.createurId ?? examen.createur?.id;

    if (
      utilisateurId === undefined ||
      utilisateurId === null ||
      createurId === undefined ||
      createurId === null
    ) {
      return false;
    }
    return Number(utilisateurId) === Number(createurId);
  }

  async function creerExamen() {
    setErreurCreationExamen("");

    if (!accessToken) {
      setErreurCreationExamen("Vous devez être connecté pour créer un examen.");
      return;
    }
    if (!titreExamen.trim()) {
      setErreurCreationExamen("Veuillez saisir le titre de l'examen.");
      return;
    }
    if (!classeExamen) {
      setErreurCreationExamen("Veuillez choisir une classe.");
      return;
    }

    setCreationExamenEnCours(true);

    try {
      const response = await fetchAuthentifiee(`${API_URL}/examens/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titre: titreExamen.trim(),
          description: descriptionExamen.trim(),
          classe: classeExamen,
          public: publicExamen,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(messageErreur(data, "Impossible de créer l'examen."));
      }

      setExamenCree(data);
      setNbQuestionsAjoutees(0);
      setTitreExamen("");
      setDescriptionExamen("");
      setClasseExamen("");
      setPublicExamen(true);

      await chargerExamens();
      setPage("ajouter-question");
    } catch (error) {
      console.error("Erreur lors de la création de l'examen :", error);
      setErreurCreationExamen(error.message || "Impossible de créer l'examen.");
    } finally {
      setCreationExamenEnCours(false);
    }
  }

  function preparerModificationExamen(examen) {
    if (!estProprietaireExamen(examen)) {
      setErreurExamens("Vous ne pouvez modifier que vos propres examens.");
      return;
    }
    setErreurModification("");
    setExamenEnModification(examen);
    setTitreModif(examen.titre || "");
    setDescriptionModif(examen.description || "");
    setClasseModif(examen.classe || "");
    setPublicModif(examen.public !== false);
    setPage("modifier-examen");
  }

  async function modifierExamen() {
    setErreurModification("");

    if (!examenEnModification) {
      setErreurModification("Aucun examen sélectionné.");
      return;
    }
    if (!estProprietaireExamen(examenEnModification)) {
      setErreurModification("Vous ne pouvez modifier que vos propres examens.");
      return;
    }
    if (!titreModif.trim()) {
      setErreurModification("Veuillez saisir le titre de l'examen.");
      return;
    }
    if (!classeModif) {
      setErreurModification("Veuillez choisir une classe.");
      return;
    }

    setModificationEnCours(true);

    try {
      const examenId = examenEnModification.id;

      const response = await fetchAuthentifiee(`${API_URL}/examens/${examenId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titre: titreModif.trim(),
          description: descriptionModif.trim(),
          classe: classeModif,
          public: publicModif,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(messageErreur(data, "Impossible de modifier l'examen."));
      }

      setExamens((anciens) =>
        anciens.map((e) => (e.id === examenId ? { ...e, ...data } : e))
      );
      setExamenCree((ancien) =>
        ancien && ancien.id === examenId ? { ...ancien, ...data } : ancien
      );
      setExamenEnModification(null);

      await chargerExamens();
      setPage("examens");
    } catch (error) {
      console.error("Erreur lors de la modification de l'examen :", error);
      setErreurModification(error.message || "Impossible de modifier l'examen.");
    } finally {
      setModificationEnCours(false);
    }
  }

  async function supprimerExamen(examen) {
    setErreurSuppression("");
    if (!examen) return;

    if (!estProprietaireExamen(examen)) {
      setErreurExamens("Vous ne pouvez supprimer que vos propres examens.");
      return;
    }

    const confirmation = window.confirm(
      `Voulez-vous vraiment supprimer l'examen « ${
        examen.titre || "sans titre"
      } » ?\n\nCette action est définitive.`
    );
    if (!confirmation) return;

    setSuppressionEnCours(true);

    try {
      const examenId = examen.id;

      const response = await fetchAuthentifiee(`${API_URL}/examens/${examenId}`, {
        method: "DELETE",
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(messageErreur(data, "Impossible de supprimer l'examen."));
      }

      setExamens((anciens) => anciens.filter((e) => e.id !== examenId));

      if (examenSelectionne && examenSelectionne.id === examenId) {
        reinitialiserPassageExamen();
      }
      if (examenCree && examenCree.id === examenId) setExamenCree(null);
      if (examenEnModification && examenEnModification.id === examenId) {
        setExamenEnModification(null);
      }

      setPage("examens");
    } catch (error) {
      console.error("Erreur lors de la suppression de l'examen :", error);
      setErreurSuppression(error.message || "Impossible de supprimer l'examen.");
    } finally {
      setSuppressionEnCours(false);
    }
  }

  async function recupererQuestions(examenId) {
    const response = await fetch(`${API_URL}/questions/examen/${examenId}`);
    if (!response.ok) {
      throw new Error("Impossible de charger les questions de cet examen.");
    }
    const data = await response.json();
    return Array.isArray(data) ? data : [];
  }

  async function selectionnerExamen(examen) {
    reinitialiserPassageExamen();
    setExamenSelectionne(examen);
    setChargementQuestionsExamen(true);

    try {
      setQuestionsExamen(await recupererQuestions(examen.id));
      setPage("passer-examen");
    } catch (error) {
      console.error("Erreur lors du chargement des questions :", error);
      setErreurExamens(error.message || "Impossible de charger les questions.");
      setExamenSelectionne(null);
    } finally {
      setChargementQuestionsExamen(false);
    }
  }

  function choisirReponseExamen(questionId, reponse) {
    setReponsesExamen((ancien) =>
      possede(ancien, questionId) ? ancien : { ...ancien, [questionId]: reponse }
    );
  }

  async function ajouterQuestion() {
    setErreurAjoutQuestion("");

    if (!accessToken) {
      setErreurAjoutQuestion("Vous devez être connecté.");
      return;
    }
    if (!examenCree) {
      setErreurAjoutQuestion("Aucun examen n'est sélectionné.");
      return;
    }
    if (!texteQuestion.trim()) {
      setErreurAjoutQuestion("Veuillez saisir la question.");
      return;
    }
    if (
      !optionA.trim() ||
      !optionB.trim() ||
      !optionC.trim() ||
      !optionD.trim()
    ) {
      setErreurAjoutQuestion("Veuillez remplir les quatre propositions.");
      return;
    }
    if (!bonneReponse) {
      setErreurAjoutQuestion("Veuillez choisir la bonne réponse.");
      return;
    }

    setAjoutQuestionEnCours(true);

    try {
      const response = await fetchAuthentifiee(`${API_URL}/questions/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texte: texteQuestion.trim(),
          option_a: optionA.trim(),
          option_b: optionB.trim(),
          option_c: optionC.trim(),
          option_d: optionD.trim(),
          bonne_reponse: bonneReponse,
          explication: explicationQuestion.trim(),
          examen_id: examenCree.id,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(messageErreur(data, "Impossible d'ajouter la question."));
      }

      setTexteQuestion("");
      setOptionA("");
      setOptionB("");
      setOptionC("");
      setOptionD("");
      setBonneReponse("");
      setExplicationQuestion("");
      setNbQuestionsAjoutees((n) => n + 1);
    } catch (error) {
      console.error("Erreur lors de l'ajout de la question :", error);
      setErreurAjoutQuestion(error.message || "Impossible d'ajouter la question.");
    } finally {
      setAjoutQuestionEnCours(false);
    }
  }

  function viderFormulaireQuestion() {
    setTexteQuestion("");
    setOptionA("");
    setOptionB("");
    setOptionC("");
    setOptionD("");
    setBonneReponse("");
    setExplicationQuestion("");
    setErreurAjoutQuestion("");
  }

  function terminerCreationExamen() {
    viderFormulaireQuestion();
    setPage("examens");
    chargerExamens();
  }

  function ouvrirCreationExamen() {
    if (!accessToken) {
      setPage("connexion");
      return;
    }
    setTitreExamen("");
    setDescriptionExamen("");
    setClasseExamen("");
    setPublicExamen(true);
    setErreurCreationExamen("");
    setExamenCree(null);
    setNbQuestionsAjoutees(0);
    viderFormulaireQuestion();
    setPage("creer-examen");
  }

  async function corrigerExamen() {
    if (!examenSelectionne || questionsExamen.length === 0) return;

    setCorrectionExamenEnCours(true);
    setErreurQuestionsExamen("");

    try {
      const payload = questionsExamen.map((q) => ({
        question_id: q.id,
        reponse: reponsesExamen[q.id] || "",
      }));

      const response = await fetch(`${API_URL}/reponses/visiteur`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examen_id: examenSelectionne.id,
          reponses: payload,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(messageErreur(data, "Impossible de corriger l'examen."));
      }

      setResultatExamen(data);
      setHistorique((ancien) =>
        [
          {
            type: "Examen",
            date: new Date().toISOString(),
            examen_id: examenSelectionne.id,
            titre: examenSelectionne.titre,
            classe: examenSelectionne.classe,
            resultat: data,
          },
          ...ancien,
        ].slice(0, 50)
      );
      setPage("resultat-examen");
    } catch (error) {
      console.error("Erreur lors de la correction de l'examen :", error);
      setErreurQuestionsExamen(error.message || "Impossible de corriger l'examen.");
    } finally {
      setCorrectionExamenEnCours(false);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Historique                                                        */
  /* ---------------------------------------------------------------- */
  function supprimerEntreeHistorique(indexASupprimer) {
    setHistorique((ancien) => ancien.filter((_, i) => i !== indexASupprimer));
  }

  function viderHistorique() {
    if (window.confirm("Voulez-vous vraiment effacer tout l'historique ?")) {
      setHistorique([]);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Rendu                                                             */
  /* ---------------------------------------------------------------- */
  const nomUtilisateur = "Fidèle";

  const navItems = [
    ["accueil", "Accueil", () => setPage("accueil")],
    ["exercices", "Exercices", ouvrirExercices],
    ["examens", "Examens", ouvrirExamens],
    ["historique", "Historique", () => setPage("historique")],
  ];

  const pageActive =
    page === "passer-examen" || page === "resultat-examen"
      ? "examens"
      : ["creer-examen", "modifier-examen", "ajouter-question"].includes(page)
      ? "examens"
      : page;

  return (
    <div className="xe">
      <style>{STYLES}</style>

      {/* Arrière-plan décoratif : « Monsieur X » */}
      <div className="bg-x" aria-hidden="true">
        <span className="bg-x-grand">Monsieur X</span>
      </div>

      <header className="head">
        <div className="wrap head-in">
          <button className="logo" onClick={() => setPage("accueil")}>
            X_Exam
          </button>

          <nav className="nav">
            {navItems.map(([cle, libelle, action]) => (
              <button
                key={cle}
                className={`nav-b${pageActive === cle ? " on" : ""}`}
                onClick={action}
              >
                {libelle}
              </button>
            ))}

            <span className="sep" aria-hidden="true" />

            {utilisateur ? (
              <>
                <button className="btn btn-p btn-sm" onClick={ouvrirCreationExamen}>
                  Créer un examen
                </button>
                <span className="who" title={nomUtilisateur}>
                  {nomUtilisateur}
                </span>
                <button className="nav-b" onClick={deconnecter}>
                  Déconnexion
                </button>
              </>
            ) : (
              <>
                <button
                  className={`nav-b${page === "connexion" ? " on" : ""}`}
                  onClick={() => {
                    setErreurConnexion("");
                    setPage("connexion");
                  }}
                >
                  Connexion
                </button>
                <button
                  className="btn btn-p btn-sm"
                  onClick={() => {
                    setErreurInscription("");
                    setMessageInscription("");
                    setIdentifiantInscription("");
                    setMotDePasseInscription("");
                    setConfirmationMdp("");
                    setPage("inscription");
                  }}
                >
                  Inscription
                </button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="wrap main">
        {/* ACCUEIL */}
        {page === "accueil" && (
          <section>
            <div className="hero">
              <h1>Révisez. Évaluez-vous. Progressez.</h1>
              <p>
                Des exercices à choix multiples par classe et par matière, des
                examens créés par la communauté, et une correction détaillée
                pour comprendre chaque erreur.
              </p>
              <div className="row gap wrap">
                <button className="btn btn-p btn-lg" onClick={ouvrirExercices}>
                  Commencer les exercices
                </button>
                <button className="btn btn-s btn-lg" onClick={ouvrirExamens}>
                  Voir les examens
                </button>
              </div>
            </div>

            {!utilisateur && (
              <div className="card mt row between wrap gap">
                <div>
                  <h2 className="h2 flat">Vous souhaitez créer un examen ?</h2>
                  <p className="muted flat">
                    Un compte est nécessaire pour créer et gérer vos examens.
                  </p>
                </div>
                <button className="btn btn-p" onClick={() => setPage("inscription")}>
                  Créer un compte
                </button>
              </div>
            )}
          </section>
        )}

        {/* CONNEXION */}
        {page === "connexion" && (
          <section className="card narrow">
            <h1 className="h1">Connexion</h1>
            <p className="muted">
              Connectez-vous pour accéder à la création d'examens.
            </p>

            {erreurConnexion && <div className="alert err">{erreurConnexion}</div>}

            <div className="form">
              <Champ label="Email ou téléphone">
                <input
                  className="inp"
                  type="text"
                  autoComplete="username"
                  value={identifiantConnexion}
                  onChange={(e) => setIdentifiantConnexion(e.target.value)}
                />
              </Champ>

              <Champ label="Mot de passe">
                <input
                  className="inp"
                  type="password"
                  autoComplete="current-password"
                  value={motDePasseConnexion}
                  onChange={(e) => setMotDePasseConnexion(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && connecter()}
                />
              </Champ>

              <button
                className="btn btn-p"
                onClick={connecter}
                disabled={connexionEnCours}
              >
                {connexionEnCours ? "Connexion..." : "Se connecter"}
              </button>

              <button className="btn btn-l" onClick={() => setPage("inscription")}>
                Pas encore de compte ? Créer un compte
              </button>
            </div>
          </section>
        )}

        {/* INSCRIPTION */}
        {page === "inscription" && (
          <section className="card narrow">
            <h1 className="h1">Créer un compte</h1>
            <p className="muted">
              Inscrivez-vous avec votre email ou votre numéro de téléphone.
            </p>

            {erreurInscription && <div className="alert err">{erreurInscription}</div>}
            {messageInscription && <div className="alert ok">{messageInscription}</div>}

            <div className="form">
              <Champ label="Email ou téléphone">
                <input
                  className="inp"
                  type="text"
                  value={identifiantInscription}
                  onChange={(e) => setIdentifiantInscription(e.target.value)}
                />
              </Champ>

              <Champ label="Mot de passe">
                <input
                  className="inp"
                  type="password"
                  autoComplete="new-password"
                  value={motDePasseInscription}
                  onChange={(e) => setMotDePasseInscription(e.target.value)}
                />
              </Champ>

              <Champ label="Confirmer le mot de passe">
                <input
                  className="inp"
                  type="password"
                  autoComplete="new-password"
                  value={confirmationMdp}
                  onChange={(e) => setConfirmationMdp(e.target.value)}
                />
              </Champ>

              <div className="row gap wrap">
                <button
                  className="btn btn-p"
                  onClick={() => inscrire("email")}
                  disabled={inscriptionEnCours}
                >
                  {inscriptionEnCours ? "Création..." : "S'inscrire par email"}
                </button>
                <button
                  className="btn btn-s"
                  onClick={() => inscrire("telephone")}
                  disabled={inscriptionEnCours}
                >
                  {inscriptionEnCours ? "Création..." : "S'inscrire par téléphone"}
                </button>
              </div>

              <button className="btn btn-l" onClick={() => setPage("connexion")}>
                J'ai déjà un compte
              </button>
            </div>
          </section>
        )}

        {/* EXERCICES */}
        {page === "exercices" && (
          <section>
            {!(exercicesDemarres && !resultat) && !resultat && (
              <div className="card">
                <h1 className="h1">Exercices</h1>
                <p className="muted">
                  Choisissez votre classe et votre matière pour démarrer une série.
                </p>

                <div className="form">
                  <Champ label="Classe">
                    <select
                      className="inp"
                      value={classe}
                      onChange={(e) => {
                        setClasse(e.target.value);
                        setSerie("");
                        setMatiere("");
                        setExercices([]);
                        setErreur("");
                      }}
                    >
                      <option value="">Choisir une classe</option>
                      {CLASSES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Champ>

                  {estLycee && (
                    <Champ label="Série">
                      <select
                        className="inp"
                        value={serie}
                        onChange={(e) => {
                          setSerie(e.target.value);
                          setMatiere("");
                          setExercices([]);
                        }}
                      >
                        <option value="">Choisir une série</option>
                        <option value="scientifique">Scientifique</option>
                        <option value="littéraire">Littéraire</option>
                      </select>
                    </Champ>
                  )}

                  {classe && (!estLycee || serie) && (
                    <Champ label="Matière">
                      <select
                        className="inp"
                        value={matiere}
                        onChange={(e) => {
                          setMatiere(e.target.value);
                          setExercices([]);
                        }}
                      >
                        <option value="">Choisir une matière</option>
                        {obtenirMatieres().map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </Champ>
                  )}

                  <button
                    className="btn btn-p"
                    onClick={chargerExercices}
                    disabled={chargement}
                  >
                    {chargement ? "Chargement..." : "Charger les exercices"}
                  </button>
                </div>

                {erreur && <div className="alert err mt">{erreur}</div>}
              </div>
            )}

            {exercices.length > 0 && !exercicesDemarres && !resultat && (
              <div className="mt">
                <PorteConsigne
                  titre={`Série d'exercices — ${matiere}`}
                  detail={`${exercices.length} question(s) · ${classe}${
                    serie ? ` · ${serie}` : ""
                  }`}
                  onDemarrer={() => setExercicesDemarres(true)}
                />
              </div>
            )}

            {exercices.length > 0 && exercicesDemarres && !resultat && (
              <Questionnaire
                items={exercices}
                index={exerciceActuel}
                setIndex={setExerciceActuel}
                choix={reponses}
                onChoisir={choisirReponse}
                onTerminer={corrigerExercices}
                enCours={correctionEnCours}
                erreur={erreur}
                entete={
                  <>
                    <h2 className="h2 flat">Exercices</h2>
                    <span className="muted">{matiere}</span>
                  </>
                }
              />
            )}

            {resultat && (
              <div className="card">
                <h1 className="h1 center-t">Résultat</h1>
                <Score resultat={resultat} />

                <Correction
                  elements={construireCorrections(
                    exercices,
                    reponses,
                    resultat,
                    "exercice_id"
                  )}
                />

                <div className="mt">
                  <button className="btn btn-p" onClick={ouvrirExercices}>
                    Refaire des exercices
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* EXAMENS */}
        {page === "examens" && (
          <section>
            <div className="card">
              <div className="row between wrap gap">
                <div>
                  <h1 className="h1 flat">Examens</h1>
                  <p className="muted">Consultez les examens disponibles.</p>
                </div>
                {utilisateur && (
                  <button className="btn btn-p" onClick={ouvrirCreationExamen}>
                    Créer un examen
                  </button>
                )}
              </div>

              <div className="filters">
                <input
                  className="inp"
                  type="search"
                  value={rechercheExamen}
                  onChange={(e) => setRechercheExamen(e.target.value)}
                  placeholder="Rechercher un examen"
                />
                <select
                  className="inp"
                  value={filtreClasseExamen}
                  onChange={(e) => setFiltreClasseExamen(e.target.value)}
                >
                  <option value="">Toutes les classes</option>
                  {CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {erreurExamens && <div className="alert err mt">{erreurExamens}</div>}
              {erreurSuppression && (
                <div className="alert err mt">{erreurSuppression}</div>
              )}
            </div>

            {chargementExamens || chargementQuestionsExamen ? (
              <div className="card mt center-t">
                <p className="flat">
                  {chargementExamens
                    ? "Chargement des examens..."
                    : "Chargement des questions..."}
                </p>
              </div>
            ) : examensFiltres.length === 0 ? (
              <div className="card mt center-t">
                <p className="flat">Aucun examen ne correspond à votre recherche.</p>
              </div>
            ) : (
              <div className="grid mt">
                {examensFiltres.map((examen) => (
                  <article key={examen.id} className="card exam">
                    <h2 className="h2 flat">{texte(examen.titre) || "Examen sans titre"}</h2>
                    <p className="muted">
                      {texte(examen.description) || "Aucune description."}
                    </p>

                    <div className="row gap wrap">
                      <span className="tag">{texte(examen.classe) || "Classe non précisée"}</span>
                      <span className="tag">{examen.public ? "Public" : "Privé"}</span>
                    </div>

                    <div className="row gap wrap mt">
                      <button
                        className="btn btn-p"
                        onClick={() => selectionnerExamen(examen)}
                      >
                        Passer l'examen
                      </button>

                      {estProprietaireExamen(examen) && (
                        <>
                          <button
                            className="btn btn-s"
                            onClick={() => preparerModificationExamen(examen)}
                          >
                            Modifier
                          </button>
                          <button
                            className="btn btn-d"
                            disabled={suppressionEnCours}
                            onClick={() => supprimerExamen(examen)}
                          >
                            Supprimer
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* CRÉER UN EXAMEN */}
        {page === "creer-examen" && (
          <section className="card narrow">
            <h1 className="h1">Créer un examen</h1>

            {!utilisateur ? (
              <div className="alert err">
                Vous devez être connecté pour créer un examen.
              </div>
            ) : (
              <>
                {erreurCreationExamen && (
                  <div className="alert err">{erreurCreationExamen}</div>
                )}

                <div className="form">
                  <Champ label="Titre de l'examen">
                    <input
                      className="inp"
                      type="text"
                      value={titreExamen}
                      onChange={(e) => setTitreExamen(e.target.value)}
                      placeholder="Exemple : Physique-Chimie, premier trimestre"
                    />
                  </Champ>

                  <Champ label="Description">
                    <textarea
                      className="inp"
                      rows={4}
                      value={descriptionExamen}
                      onChange={(e) => setDescriptionExamen(e.target.value)}
                    />
                  </Champ>

                  <Champ label="Classe">
                    <select
                      className="inp"
                      value={classeExamen}
                      onChange={(e) => setClasseExamen(e.target.value)}
                    >
                      <option value="">Choisir une classe</option>
                      {CLASSES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Champ>

                  <label className="check">
                    <input
                      type="checkbox"
                      checked={publicExamen}
                      onChange={(e) => setPublicExamen(e.target.checked)}
                    />
                    <span>Examen public</span>
                  </label>

                  <div className="row gap wrap">
                    <button
                      className="btn btn-p"
                      onClick={creerExamen}
                      disabled={creationExamenEnCours}
                    >
                      {creationExamenEnCours ? "Création..." : "Créer l'examen"}
                    </button>
                    <button className="btn btn-s" onClick={ouvrirExamens}>
                      Annuler
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* MODIFIER UN EXAMEN */}
        {page === "modifier-examen" && (
          <section className="card narrow">
            <h1 className="h1">Modifier l'examen</h1>

            {!examenEnModification ? (
              <div className="alert err">Aucun examen sélectionné.</div>
            ) : (
              <>
                {erreurModification && (
                  <div className="alert err">{erreurModification}</div>
                )}

                <div className="form">
                  <Champ label="Titre de l'examen">
                    <input
                      className="inp"
                      type="text"
                      value={titreModif}
                      onChange={(e) => setTitreModif(e.target.value)}
                    />
                  </Champ>

                  <Champ label="Description">
                    <textarea
                      className="inp"
                      rows={4}
                      value={descriptionModif}
                      onChange={(e) => setDescriptionModif(e.target.value)}
                    />
                  </Champ>

                  <Champ label="Classe">
                    <select
                      className="inp"
                      value={classeModif}
                      onChange={(e) => setClasseModif(e.target.value)}
                    >
                      <option value="">Choisir une classe</option>
                      {CLASSES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Champ>

                  <label className="check">
                    <input
                      type="checkbox"
                      checked={publicModif}
                      onChange={(e) => setPublicModif(e.target.checked)}
                    />
                    <span>Examen public</span>
                  </label>

                  <div className="row gap wrap">
                    <button
                      className="btn btn-p"
                      onClick={modifierExamen}
                      disabled={modificationEnCours}
                    >
                      {modificationEnCours ? "Enregistrement..." : "Enregistrer"}
                    </button>
                    <button
                      className="btn btn-s"
                      onClick={() => {
                        setExamenEnModification(null);
                        setPage("examens");
                      }}
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* AJOUTER UNE QUESTION */}
        {page === "ajouter-question" && (
          <section className="card narrow">
            <h1 className="h1">Ajouter une question</h1>

            {examenCree && (
              <div className="info">
                <div>
                  <strong>Examen :</strong> {texte(examenCree.titre)}
                </div>
                <div>
                  <strong>Classe :</strong> {texte(examenCree.classe)}
                </div>
                <div>
                  <strong>Questions ajoutées :</strong> {nbQuestionsAjoutees}
                </div>
              </div>
            )}

            {erreurAjoutQuestion && (
              <div className="alert err">{erreurAjoutQuestion}</div>
            )}

            <div className="form">
              <Champ label="Question">
                <textarea
                  className="inp"
                  rows={4}
                  value={texteQuestion}
                  onChange={(e) => setTexteQuestion(e.target.value)}
                />
              </Champ>

              {[
                ["Proposition A", optionA, setOptionA],
                ["Proposition B", optionB, setOptionB],
                ["Proposition C", optionC, setOptionC],
                ["Proposition D", optionD, setOptionD],
              ].map(([label, valeur, setter]) => (
                <Champ key={label} label={label}>
                  <input
                    className="inp"
                    type="text"
                    value={valeur}
                    onChange={(e) => setter(e.target.value)}
                  />
                </Champ>
              ))}

              <Champ label="Bonne réponse">
                <select
                  className="inp"
                  value={bonneReponse}
                  onChange={(e) => setBonneReponse(e.target.value)}
                >
                  <option value="">Choisir la bonne réponse</option>
                  {LETTRES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </Champ>

              <Champ label="Explication de la réponse (facultative)">
                <textarea
                  className="inp"
                  rows={4}
                  value={explicationQuestion}
                  onChange={(e) => setExplicationQuestion(e.target.value)}
                />
              </Champ>

              <div className="row gap wrap">
                <button
                  className="btn btn-p"
                  onClick={ajouterQuestion}
                  disabled={ajoutQuestionEnCours}
                >
                  {ajoutQuestionEnCours ? "Ajout..." : "Ajouter la question"}
                </button>
                <button className="btn btn-s" onClick={terminerCreationExamen}>
                  Terminer
                </button>
              </div>
            </div>
          </section>
        )}

        {/* PASSER UN EXAMEN */}
        {page === "passer-examen" &&
          (chargementQuestionsExamen ? (
            <div className="card center-t">
              <p className="flat">Chargement des questions...</p>
            </div>
          ) : questionsExamen.length === 0 ? (
            <div className="card narrow">
              <h1 className="h1">{texte(examenSelectionne?.titre) || "Examen"}</h1>
              <div className="alert err">Cet examen ne contient aucune question.</div>
              <button className="btn btn-p" onClick={ouvrirExamens}>
                Retour aux examens
              </button>
            </div>
          ) : !examenDemarre ? (
            <PorteConsigne
              titre={texte(examenSelectionne?.titre) || "Examen"}
              detail={`${questionsExamen.length} question(s) · ${texte(
                examenSelectionne?.classe
              )}`}
              onDemarrer={() => setExamenDemarre(true)}
            />
          ) : (
            <Questionnaire
              items={questionsExamen}
              index={questionExamenActuelle}
              setIndex={setQuestionExamenActuelle}
              choix={reponsesExamen}
              onChoisir={choisirReponseExamen}
              onTerminer={corrigerExamen}
              enCours={correctionExamenEnCours}
              erreur={erreurQuestionsExamen}
              entete={
                <>
                  <h1 className="h2 flat">{texte(examenSelectionne?.titre)}</h1>
                  <span className="muted">
                    Classe : {texte(examenSelectionne?.classe)}
                  </span>
                </>
              }
            />
          ))}

        {/* RÉSULTAT EXAMEN */}
        {page === "resultat-examen" && (
          <section className="card">
            <h1 className="h1 center-t flat">Résultat de l'examen</h1>
            <p className="center-t muted">{texte(examenSelectionne?.titre)}</p>

            {resultatExamen ? (
              <>
                <Score resultat={resultatExamen} />
                <Correction
                  elements={construireCorrections(
                    questionsExamen,
                    reponsesExamen,
                    resultatExamen,
                    "question_id"
                  )}
                />
              </>
            ) : (
              <p>Aucun résultat disponible.</p>
            )}

            <div className="mt">
              <button className="btn btn-p" onClick={ouvrirExamens}>
                Retour aux examens
              </button>
            </div>
          </section>
        )}

        {/* HISTORIQUE */}
        {page === "historique" &&
          (() => {
            const entrees = historique
              .map((element, index) => ({ element, index }))
              .filter(
                ({ element }) =>
                  filtreHistorique === "Tous" || element.type === filtreHistorique
              );

            const scores = historique
              .map((e) => obtenirPourcentage(e.resultat))
              .filter((p) => p !== null && p !== undefined);

            const moyenne = scores.length
              ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
              : null;
            const meilleur = scores.length ? Math.max(...scores) : null;

            return (
              <section className="card">
                <div className="row between wrap gap">
                  <h1 className="h1 flat">Historique</h1>
                  {historique.length > 0 && (
                    <button className="btn btn-s" onClick={viderHistorique}>
                      Tout effacer
                    </button>
                  )}
                </div>

                {historique.length === 0 ? (
                  <div className="center-t pad">
                    <p>Aucun résultat enregistré pour le moment.</p>
                    <button className="btn btn-p" onClick={ouvrirExercices}>
                      Commencer un exercice
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="stats">
                      <div className="stat">
                        <b>{historique.length}</b>
                        <span>Tentatives</span>
                      </div>
                      <div className="stat">
                        <b>{moyenne !== null ? `${moyenne} %` : "—"}</b>
                        <span>Moyenne</span>
                      </div>
                      <div className="stat">
                        <b>{meilleur !== null ? `${meilleur} %` : "—"}</b>
                        <span>Meilleur score</span>
                      </div>
                    </div>

                    <div className="row gap wrap mb">
                      {[
                        ["Tous", "Tous"],
                        ["Exercices", "Exercices"],
                        ["Examen", "Examens"],
                      ].map(([valeur, libelle]) => (
                        <button
                          key={valeur}
                          className={`btn btn-sm ${
                            filtreHistorique === valeur ? "btn-p" : "btn-s"
                          }`}
                          onClick={() => setFiltreHistorique(valeur)}
                        >
                          {libelle}
                        </button>
                      ))}
                    </div>

                    {entrees.length === 0 ? (
                      <p className="muted">Aucune entrée dans cette catégorie.</p>
                    ) : (
                      <div className="col gap">
                        {entrees.map(({ element, index }) => {
                          const p = obtenirPourcentage(element.resultat);
                          const estExamen = element.type === "Examen";

                          return (
                            <div key={`${element.date}-${index}`} className="hist">
                              <div className="row between wrap">
                                <strong className="or">
                                  {estExamen ? "Examen" : "Exercices"}
                                </strong>
                                <span className="muted small">
                                  {new Date(element.date).toLocaleString("fr-FR")}
                                </span>
                              </div>

                              <p className="flat">
                                {estExamen ? (
                                  <>
                                    <strong>{texte(element.titre)}</strong> ·{" "}
                                    {texte(element.classe)}
                                  </>
                                ) : (
                                  <>
                                    <strong>{texte(element.matiere)}</strong> ·{" "}
                                    {texte(element.classe)}
                                    {element.serie ? ` · ${texte(element.serie)}` : ""}
                                  </>
                                )}
                              </p>

                              <div className="row between wrap">
                                {element.resultat ? (
                                  <span
                                    className="badge"
                                    style={{
                                      background:
                                        p !== null ? couleurScore(p) : "var(--or)",
                                      color: "#fff",
                                    }}
                                  >
                                    {p !== null ? `${p} %` : "Disponible"}
                                  </span>
                                ) : (
                                  <span />
                                )}
                                <button
                                  className="btn btn-l"
                                  onClick={() => supprimerEntreeHistorique(index)}
                                >
                                  Supprimer
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })()}
      </main>

      <footer className="foot">
        <div className="wrap">
          © {new Date().getFullYear()} X_Exam — Plateforme d'exercices et d'examens
        </div>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Feuille de style                                                    */
/* ------------------------------------------------------------------ */

const STYLES = `
.xe{
  --or:#2f5f9e; --or-d:#1f457a; --or-l:#eef4fb; --or-b:#bcd3ee;
  --tx:#10243e; --mu:#5b6b7f; --bd:#dbe4ee; --bg:#f4f8fc;
  --ok:#15803d; --ok-l:#ecfdf3; --ko:#b91c1c; --ko-l:#fef2f2;
  --ombre:0 6px 24px rgba(16,36,62,.07);
  --ombre-h:0 12px 32px rgba(16,36,62,.13);
  min-height:100vh; display:flex; flex-direction:column;
  position:relative; isolation:isolate;
  background:linear-gradient(160deg,#f7faff 0%,#eaf1fa 55%,#e0eaf7 100%);
  background-attachment:fixed; color:var(--tx);
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  font-size:16px; line-height:1.55;
  -webkit-font-smoothing:antialiased;
}
.xe *,.xe *::before,.xe *::after{box-sizing:border-box}
.xe button{font:inherit}

/* ---- Arrière-plan « Monsieur X » ---- */
.xe .bg-x{
  position:fixed; inset:0; z-index:0; pointer-events:none;
  overflow:hidden; user-select:none; contain:paint;
}
.xe .bg-x::before{
  content:""; position:absolute; inset:-30%;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='170'><text x='50%25' y='50%25' text-anchor='middle' dominant-baseline='middle' font-family='Georgia,serif' font-style='italic' font-weight='700' font-size='26' fill='%232f5f9e' fill-opacity='0.055' transform='rotate(-22 150 85)'>Monsieur X</text></svg>");
  background-size:300px 170px;
  background-position:center;
}
.xe .bg-x-grand{
  position:absolute; top:50%; left:50%;
  transform:translate(-50%,-50%) rotate(-12deg);
  font-family:Georgia,"Times New Roman",serif; font-style:italic; font-weight:800;
  font-size:clamp(64px,16vw,220px); letter-spacing:-.045em; white-space:nowrap;
  color:var(--or); opacity:.085;
  text-shadow:0 8px 35px rgba(47,95,158,.07);
}
.xe .head,.xe .main,.xe .foot{position:relative; z-index:1}

.xe .wrap{width:100%; max-width:1140px; margin:0 auto; padding:0 20px}
.xe .main{flex:1; padding-top:28px; padding-bottom:56px; animation:xe-apparition .35s ease both}
@keyframes xe-apparition{from{opacity:0; transform:translateY(8px)} to{opacity:1; transform:none}}

/* ---- En-tête ---- */
.xe .head{position:sticky; top:0; z-index:50; background:rgba(255,255,255,.88); backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px); border-bottom:1px solid var(--bd); box-shadow:0 2px 14px rgba(16,36,62,.05)}
.xe .head::after{content:""; position:absolute; left:0; right:0; bottom:-1px; height:3px; background:linear-gradient(90deg,var(--or-d),var(--or),#6ea0dc)}
.xe .head-in{display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; padding-top:12px; padding-bottom:12px}
.xe .logo{border:0; background:none; cursor:pointer; padding:0; font-size:23px; font-weight:800; letter-spacing:-.02em; background:linear-gradient(135deg,var(--or-d),var(--or) 60%,#6ea0dc); -webkit-background-clip:text; background-clip:text; color:transparent; -webkit-text-fill-color:transparent}
.xe .nav{display:flex; align-items:center; gap:4px; flex-wrap:wrap}
.xe .nav-b{border:0; background:none; cursor:pointer; padding:8px 13px; border-radius:8px; color:var(--mu); font-size:15px; font-weight:500; transition:background .15s,color .15s}
.xe .nav-b:hover{background:var(--or-l); color:var(--or-d)}
.xe .nav-b.on{color:var(--or-d); background:var(--or-l); font-weight:600; box-shadow:inset 0 -2px 0 var(--or)}
.xe .sep{width:1px; height:22px; background:var(--bd); margin:0 8px}
.xe .who{max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:14px; color:var(--mu); padding:0 8px}

/* ---- Boutons ---- */
.xe .btn{display:inline-flex; align-items:center; justify-content:center; gap:6px; border:1px solid transparent; border-radius:10px; padding:10px 18px; font-size:15px; font-weight:600; cursor:pointer; transition:background .15s,border-color .15s,color .15s,transform .15s,box-shadow .15s}
.xe .btn:focus-visible,.xe .nav-b:focus-visible,.xe .opt:focus-visible,.xe .logo:focus-visible{outline:2px solid var(--or); outline-offset:2px}
.xe .btn:disabled{opacity:.45; cursor:not-allowed}
.xe .btn-p{background:linear-gradient(135deg,var(--or),var(--or-d)); color:#fff; box-shadow:0 4px 14px rgba(47,95,158,.30)}
.xe .btn-p:hover:not(:disabled){transform:translateY(-1px); box-shadow:0 8px 20px rgba(47,95,158,.38)}
.xe .btn-p:active:not(:disabled){transform:translateY(0)}
.xe .btn-s{background:#fff; color:var(--or-d); border-color:var(--or-b)}
.xe .btn-s:hover:not(:disabled){background:var(--or-l); border-color:var(--or); transform:translateY(-1px)}
.xe .btn-d{background:#fff; color:var(--ko); border-color:#f3c5c5}
.xe .btn-d:hover:not(:disabled){background:var(--ko-l)}
.xe .btn-l{background:none; color:var(--or-d); padding:8px 4px}
.xe .btn-l:hover:not(:disabled){text-decoration:underline}
.xe .btn-sm{padding:7px 14px; font-size:14px}
.xe .btn-lg{padding:13px 26px; font-size:16px}

/* ---- Cartes et titres ---- */
.xe .card{background:rgba(255,255,255,.93); border:1px solid var(--bd); border-radius:16px; padding:26px; box-shadow:var(--ombre)}
.xe .card.narrow{max-width:720px; margin:0 auto}
.xe .exam{display:flex; flex-direction:column}
.xe .h1{font-size:28px; line-height:1.2; margin:0 0 6px; letter-spacing:-.02em}
.xe .h2{font-size:20px; line-height:1.3; margin:0 0 10px}
.xe .flat{margin:0}
.xe .eyebrow{margin:0 0 4px; font-size:13px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:var(--or)}
.xe .muted{color:var(--mu)}
.xe .small{font-size:14px}
.xe .or{color:var(--or-d)}
.xe .center-t{text-align:center}
.xe .pad{padding:24px}
.xe .mt{margin-top:20px}
.xe .mb{margin-bottom:16px}
.xe .row{display:flex; align-items:center}
.xe .row.between{justify-content:space-between}
.xe .row.center{justify-content:center}
.xe .row.wrap{flex-wrap:wrap}
.xe .row.gap,.xe .col.gap{gap:10px}
.xe .col{display:flex; flex-direction:column}

/* ---- Accueil ---- */
.xe .hero{position:relative; overflow:hidden; background:linear-gradient(135deg,rgba(255,255,255,.96) 0%,rgba(238,244,251,.94) 100%); border:1px solid var(--bd); border-left:6px solid var(--or); border-radius:18px; padding:48px 38px; box-shadow:var(--ombre-h)}
.xe .hero::after{content:""; position:absolute; right:-70px; top:-70px; width:240px; height:240px; border-radius:50%; background:radial-gradient(circle,rgba(47,95,158,.16),transparent 70%); pointer-events:none}
.xe .hero h1{margin:0 0 12px; font-size:40px; line-height:1.15; letter-spacing:-.03em; max-width:640px}
.xe .hero p{margin:0 0 26px; max-width:620px; color:var(--mu); font-size:18px}

/* ---- Formulaires ---- */
.xe .form{display:flex; flex-direction:column; gap:16px; margin-top:12px}
.xe .field{display:flex; flex-direction:column; gap:6px}
.xe .field label{font-size:14px; font-weight:600}
.xe .inp{width:100%; padding:11px 13px; border:1px solid #c7d3e1; border-radius:10px; background:#fff; color:var(--tx); font:inherit; font-size:15px; transition:border-color .15s,box-shadow .15s}
.xe .inp:hover{border-color:#a9bbd1}
.xe .inp:focus{outline:none; border-color:var(--or); box-shadow:0 0 0 4px rgba(47,95,158,.16)}
.xe textarea.inp{resize:vertical}
.xe .check{display:flex; align-items:center; gap:10px; cursor:pointer; font-size:15px}
.xe .check input{width:18px; height:18px; accent-color:var(--or); cursor:pointer}
.xe .filters{display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px; margin-top:16px}

/* ---- Messages ---- */
.xe .alert{border-radius:10px; padding:12px 14px; margin:0 0 16px; font-size:15px; border:1px solid}
.xe .alert.err{background:var(--ko-l); color:var(--ko); border-color:#f3c5c5}
.xe .alert.ok{background:var(--ok-l); color:var(--ok); border-color:#b7e4c7}
.xe .info{background:var(--or-l); border:1px solid var(--or-b); border-radius:10px; padding:12px 14px; margin-bottom:16px; font-size:15px}

.xe .grid{display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:18px}
.xe .tag{display:inline-block; padding:2px 11px; border-radius:999px; background:var(--or-l); color:var(--or-d); font-size:13px; font-weight:600; border:1px solid var(--or-b)}

/* ---- Consigne et questionnaire ---- */
.xe .consigne{margin:20px 0; padding:16px 18px; background:linear-gradient(135deg,var(--or-l),#fff); border:1px solid var(--or-b); border-left:5px solid var(--or); border-radius:10px}
.xe .consigne strong{display:block; margin-bottom:4px; color:var(--or-d); text-transform:uppercase; font-size:13px; letter-spacing:.06em}
.xe .consigne p{margin:0; font-weight:600}
.xe .rappel{font-size:13px; color:var(--or-d); background:var(--or-l); border-radius:8px; padding:6px 10px; margin:0 0 16px}

.xe .prog{height:8px; background:#e3ebf4; border-radius:999px; overflow:hidden; margin-top:14px}
.xe .prog span{display:block; height:100%; background:linear-gradient(90deg,var(--or),#6ea0dc); border-radius:999px; transition:width .3s ease}
.xe .enonce{font-size:19px; font-weight:600; line-height:1.5; margin:8px 0 18px}
.xe .small-enonce{font-size:16px; margin:10px 0}

.xe .opt{display:flex; align-items:flex-start; gap:12px; width:100%; text-align:left; padding:13px 14px; margin-bottom:10px; background:#fff; color:var(--tx); border:1px solid var(--bd); border-radius:12px; font-size:16px; cursor:pointer; transition:border-color .15s,background .15s,transform .15s,box-shadow .15s}
.xe .opt:hover:not(:disabled){border-color:var(--or); background:var(--or-l); transform:translateX(3px); box-shadow:0 4px 12px rgba(47,95,158,.10)}
.xe .opt:disabled{cursor:default; color:var(--tx)}
.xe .opt .lt{flex:none; width:30px; height:30px; display:grid; place-items:center; border-radius:8px; background:#e8eff7; font-weight:700; font-size:14px; transition:background .15s,color .15s}
.xe .opt.sel{border:2px solid var(--or); background:var(--or-l); padding:12px 13px}
.xe .opt.sel .lt{background:var(--or); color:#fff}

/* ---- Résultats et corrections ---- */
.xe .score-box{text-align:center; padding:12px 0 8px}
.xe .score{font-size:56px; font-weight:800; letter-spacing:-.03em; line-height:1.1}
.xe .corrections{margin-top:28px; border-top:1px solid var(--bd); padding-top:22px}
.xe .corr{border:1px solid var(--bd); border-left:5px solid #c0cddc; border-radius:12px; padding:16px 18px; margin-bottom:14px; background:#fff; transition:box-shadow .15s}
.xe .corr:hover{box-shadow:var(--ombre)}
.xe .corr.juste{border-left-color:var(--ok)}
.xe .corr.faux{border-left-color:var(--ko)}
.xe .badge{display:inline-block; padding:3px 12px; border-radius:999px; font-size:13px; font-weight:700}
.xe .badge.ok{background:var(--ok-l); color:var(--ok)}
.xe .badge.ko{background:var(--ko-l); color:var(--ko)}
.xe .dl{display:grid; grid-template-columns:150px 1fr; gap:8px 14px; margin:0}
.xe .dl dt{color:var(--mu); font-size:14px; font-weight:600}
.xe .dl dd{margin:0}

/* ---- Statistiques et historique ---- */
.xe .stats{display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:12px; margin:20px 0}
.xe .stat{border:1px solid var(--bd); border-radius:12px; padding:16px 14px; text-align:center; background:linear-gradient(180deg,#fff,var(--bg)); transition:transform .15s,box-shadow .15s}
.xe .stat:hover{transform:translateY(-2px); box-shadow:var(--ombre)}
.xe .stat b{display:block; font-size:28px; color:var(--or-d)}
.xe .stat span{color:var(--mu); font-size:14px}
.xe .hist{border:1px solid var(--bd); border-radius:12px; padding:14px 16px; background:#fff; transition:box-shadow .15s,border-color .15s}
.xe .hist:hover{box-shadow:var(--ombre); border-color:var(--or-b)}

/* ---- Pied de page ---- */
.xe .foot{border-top:1px solid var(--bd); background:rgba(255,255,255,.88); padding:20px 0; text-align:center; color:var(--mu); font-size:14px}

@media (max-width:640px){
  .xe .hero{padding:28px 20px}
  .xe .hero h1{font-size:28px}
  .xe .card{padding:20px 16px}
  .xe .dl{grid-template-columns:1fr; gap:2px}
  .xe .dl dd{margin-bottom:8px}
  .xe .sep{display:none}
  .xe .bg-x-grand{font-size:22vw}
}

@media (prefers-reduced-motion:reduce){
  .xe *,.xe *::before,.xe *::after{animation:none !important; transition:none !important}
}
`;

export default App;
