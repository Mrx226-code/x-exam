from sqlalchemy.orm import Session

from app.models.models import Reponse, Question, Examen


def create_reponse(
    db: Session,
    question_id: int,
    eleve_id: int,
    reponse: str
):
    reponse = reponse.upper()

    if reponse not in ["A", "B", "C", "D"]:
        raise ValueError(
            "La réponse doit être A, B, C ou D"
        )

    question = db.query(Question).filter(
        Question.id == question_id
    ).first()

    if not question:
        return None

    reponse_existante = db.query(Reponse).filter(
        Reponse.question_id == question_id,
        Reponse.eleve_id == eleve_id
    ).first()

    if reponse_existante:
        raise ValueError(
            "Vous avez déjà répondu à cette question."
        )

    est_correcte = (
        reponse == question.bonne_reponse.upper()
    )

    nouvelle_reponse = Reponse(
        question_id=question_id,
        eleve_id=eleve_id,
        reponse=reponse,
        est_correcte=est_correcte
    )

    db.add(nouvelle_reponse)
    db.commit()
    db.refresh(nouvelle_reponse)

    return nouvelle_reponse


def create_reponse_visiteur(
    db: Session,
    examen_id: int,
    reponses: list
):
    examen = db.query(Examen).filter(
        Examen.id == examen_id
    ).first()

    if not examen:
        return None

    if not examen.public:
        raise PermissionError(
            "Cet examen nécessite un compte."
        )

    questions = db.query(Question).filter(
        Question.examen_id == examen_id
    ).order_by(
        Question.id
    ).all()

    if not questions:
        return {
            "pourcentage": 0,
            "total_questions": 0,
            "bonnes_reponses": 0,
            "mauvaises_reponses": 0,
            "corrections": []
        }

    reponses_dict = {}

    for item in reponses:
        question_id = getattr(
            item,
            "question_id",
            None
        )

        valeur = getattr(
            item,
            "reponse",
            ""
        )

        if question_id is None:
            continue

        valeur = (valeur or "").upper()

        if valeur and valeur not in ["A", "B", "C", "D"]:
            raise ValueError(
                "La réponse doit être A, B, C ou D"
            )

        reponses_dict[question_id] = valeur

    corrections = []
    bonnes_reponses = 0

    for question in questions:
        reponse_eleve = reponses_dict.get(
            question.id,
            ""
        )

        bonne_reponse = (
            question.bonne_reponse or ""
        ).upper()

        est_correcte = (
            bool(reponse_eleve)
            and reponse_eleve == bonne_reponse
        )

        if est_correcte:
            bonnes_reponses += 1

        corrections.append({
            "question_id": question.id,
            "enonce": question.texte,
            "reponse": reponse_eleve or None,
            "bonne_reponse": bonne_reponse,
            "explication": question.explication,
            "est_correcte": est_correcte
        })

    total_questions = len(questions)

    mauvaises_reponses = (
        total_questions - bonnes_reponses
    )

    pourcentage = (
        (bonnes_reponses / total_questions) * 100
        if total_questions > 0
        else 0
    )

    return {
        "pourcentage": round(pourcentage, 2),
        "total_questions": total_questions,
        "bonnes_reponses": bonnes_reponses,
        "mauvaises_reponses": mauvaises_reponses,
        "corrections": corrections
    }