import os

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import declarative_base, sessionmaker


# Récupération de l'adresse de la base de données
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "sqlite:///./x_exam.db"
)


# Adaptation de l'adresse PostgreSQL pour psycopg2
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgres://",
        "postgresql+psycopg2://",
        1
    )

elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace(
        "postgresql://",
        "postgresql+psycopg2://",
        1
    )


# Diagnostic sécurisé de la connexion
try:
    url_info = make_url(DATABASE_URL)

    print("=== DIAGNOSTIC DATABASE ===")
    print("Utilisateur :", url_info.username)
    print("Hôte :", url_info.host)
    print("Port :", url_info.port)
    print("Base :", url_info.database)
    print("===========================")

except Exception as erreur:
    print("Erreur de lecture DATABASE_URL :", erreur)


# Création du moteur de connexion
engine = create_engine(
    DATABASE_URL,
    connect_args=(
        {"check_same_thread": False}
        if DATABASE_URL.startswith("sqlite")
        else {}
    ),
    pool_pre_ping=True,
    pool_recycle=300
)


# Gestion des sessions
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine
)


# Base des modèles SQLAlchemy
Base = declarative_base()