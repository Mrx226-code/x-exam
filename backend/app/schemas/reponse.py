from pydantic import BaseModel


# =========================================================
# RÉPONSE D'UNE QUESTION
# =========================================================

class ReponseCreate(BaseModel):
    question_id: int
    reponse: str


# =========================================================
# RÉPONSE D'UN ÉLÈVE CONNECTÉ
# =========================================================

class ReponseResponse(BaseModel):
    id: int
    question_id: int
    eleve_id: int
    reponse: str
    est_correcte: bool

    class Config:
        from_attributes = True


# =========================================================
# RÉPONSE D'UNE QUESTION D'EXAMEN
# =========================================================

class ReponseExamenItem(BaseModel):
    question_id: int
    reponse: str


# =========================================================
# ENVOI DES RÉPONSES D'UN EXAMEN
# =========================================================

class ReponsesExamenCreate(BaseModel):
    examen_id: int
    reponses: list[ReponseExamenItem]


# =========================================================
# CORRECTION D'UNE QUESTION D'EXAMEN
# =========================================================

class CorrectionExamenResponse(BaseModel):
    question_id: int
    enonce: str
    reponse: str | None = None
    bonne_reponse: str
    explication: str | None = None
    est_correcte: bool


# =========================================================
# RÉSULTAT COMPLET DE L'EXAMEN
# =========================================================

class ReponseVisiteurResponse(BaseModel):
    pourcentage: float
    total_questions: int
    bonnes_reponses: int
    mauvaises_reponses: int
    corrections: list[CorrectionExamenResponse]