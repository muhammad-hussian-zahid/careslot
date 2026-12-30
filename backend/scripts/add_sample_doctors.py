"""Adds two sample doctors to every seeded specialty. Doctors that already exist are left alone."""

from datetime import time
from pathlib import Path
import os
import secrets
import sys

from sqlalchemy import select

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import DoctorProfile, Specialty, User, WeeklyAvailabilityRule

MON, TUE, WED, THU, FRI, SAT = range(6)

# specialty, email name, full name, visit minutes, working days, starts, ends, bio
DOCTORS = [
    ("Cardiology", "bilal.siddiqui", "Dr. Bilal Siddiqui", 30, (MON, TUE, WED, THU), 9, 14,
     "Sees adults about chest discomfort, palpitations and high blood pressure, and explains each test before it is booked."),
    ("Cardiology", "hina.qureshi", "Dr. Hina Qureshi", 45, (TUE, THU, FRI, SAT), 12, 18,
     "Helps patients manage long-term heart conditions, with time to go through medicines and daily habits."),
    ("Dermatology", "mahnoor.ali", "Dr. Mahnoor Ali", 20, (MON, WED, FRI), 10, 16,
     "Treats acne, eczema and rashes, and keeps skin care routines simple enough to follow."),
    ("Dermatology", "usman.tariq", "Dr. Usman Tariq", 30, (TUE, THU, SAT), 11, 18,
     "Looks after hair loss, nail problems and changing moles, with clear next steps after every visit."),
    ("Family Medicine", "fatima.raza", "Dr. Fatima Raza", 30, (MON, TUE, WED, THU, FRI), 8, 13,
     "Morning appointments for check-ups, fevers, coughs and ongoing care for the whole family."),
    ("Family Medicine", "omar.farooq", "Dr. Omar Farooq", 20, (MON, WED, THU, SAT), 14, 20,
     "Afternoon and evening visits for everyday illness, diabetes follow-ups and general health questions."),
    ("Pediatrics", "sana.malik", "Dr. Sana Malik", 30, (MON, TUE, THU, FRI), 9, 15,
     "Cares for babies and young children, and makes room for every question parents bring."),
    ("Pediatrics", "hamza.sheikh", "Dr. Hamza Sheikh", 30, (WED, FRI, SAT), 13, 19,
     "Sees school-age children and teenagers about allergies, asthma, growth and common infections."),
    ("Orthopedics", "zainab.hussain", "Dr. Zainab Hussain", 30, (MON, WED, THU), 10, 17,
     "Helps with back, neck and knee pain, starting with movement and exercise wherever possible."),
    ("Orthopedics", "imran.javed", "Dr. Imran Javed", 45, (TUE, FRI, SAT), 9, 15,
     "Treats sports injuries, sprains and joint stiffness, and plans the return to normal activity."),
]


def add_doctors() -> None:
    password = os.environ.get("SAMPLE_DOCTOR_PASSWORD") or secrets.token_urlsafe(15)
    added = 0
    with SessionLocal() as db:
        specialties = {item.name: item for item in db.scalars(select(Specialty))}
        missing = {row[0] for row in DOCTORS} - specialties.keys()
        if missing:
            raise SystemExit(f"Missing specialties: {', '.join(sorted(missing))}. Run scripts/seed.py first.")
        for specialty, handle, full_name, minutes, days, starts, ends, bio in DOCTORS:
            email = f"{handle}@careslot.dev"
            if db.scalar(select(User.id).where(User.email == email)) is not None:
                print(f"Already there: {full_name}")
                continue
            user = User(email=email, full_name=full_name, role="doctor", password_hash=hash_password(password))
            db.add(user)
            db.flush()
            profile = DoctorProfile(user_id=user.id, specialty_id=specialties[specialty].id, bio=bio, consultation_minutes=minutes)
            db.add(profile)
            db.flush()
            db.add_all([
                WeeklyAvailabilityRule(doctor_id=profile.id, weekday=day, start_time=time(starts), end_time=time(ends))
                for day in days
            ])
            added += 1
            print(f"Added: {full_name} ({specialty}), {email}")
        db.commit()
    print(f"{added} doctors added.")
    if added:
        print(f"Password for the doctors added now: {password}")


if __name__ == "__main__":
    add_doctors()
