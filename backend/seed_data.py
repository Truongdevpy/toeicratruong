import os
import json
from pathlib import Path
from datetime import datetime, timedelta
from database import engine, SessionLocal, Base
import models
from auth import hash_password
from personalization_engine import generate_default_roadmap
from timezone_utils import utc_now

WEB_READY_DIR = Path(__file__).resolve().parent.parent / "data" / "data" / "web_ready"

def _resolve_seed_password(env_var: str) -> str:
    import secrets
    return (os.getenv(env_var) or "").strip() or secrets.token_urlsafe(16)


def seed_all():
    env_name = (os.getenv("ENVIRONMENT") or "development").strip().lower()
    if env_name in ("production", "prod", "staging") and (os.getenv("ALLOW_SEED_IN_PROD") or "").strip().lower() != "true":
        raise RuntimeError("seed_all() is disabled in production/staging unless ALLOW_SEED_IN_PROD=true.")
    print("Creating all tables in platform.db...")
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    # 1. Create or ensure Demo Student and Admin Users
    student = db.query(models.User).filter(models.User.email == "student@toeicai.vn").first()
    if not student:
        student_pwd = _resolve_seed_password("SEED_STUDENT_PASSWORD")
        student = models.User(
            email="student@toeicai.vn",
            password_hash=hash_password(student_pwd),
            full_name="Trần Quang Trường",
            avatar_url="",
            role="student"
        )
        db.add(student)
        db.flush()

        profile = models.UserProfile(
            user_id=student.id,
            current_score=425,
            target_score=650,
            study_purpose="TOEIC",
            daily_minutes=45,
            today_minutes_completed=30,
            streak_days=7,
            focus_skills=json.dumps(["Listening", "Reading", "Grammar", "Vocabulary"]),
            weak_areas=json.dumps(["Listening Part 3", "Word Form", "Reading Part 7 Single Passage"]),
            strengths=json.dumps(["Listening Part 1", "Reading Part 5 Basic Tenses", "Office Vocabulary"]),
            cefr_level="B1",
            onboarding_completed=True,
            placement_completed=True
        )
        db.add(profile)

        # Create Learning Path & Nodes
        path = models.LearningPath(
            user_id=student.id,
            title="Lộ trình TOEIC 650 Cá nhân hóa",
            current_score=425,
            target_score=650,
            estimated_weeks=12,
            adaptive_weights=json.dumps({"grammar": 35, "listening": 30, "reading": 20, "vocabulary": 15}),
            last_adaptation_reason="Hệ thống ưu tiên Grammar và Word Form do tỷ lệ đúng bài tập gần đây dưới 45%."
        )
        db.add(path)
        db.flush()

        nodes_data = generate_default_roadmap(425, 650)
        for nd in nodes_data:
            node = models.LearningNode(
                path_id=path.id,
                order_index=nd["order_index"],
                title=nd["title"],
                description=nd["description"],
                skill=nd["skill"],
                status=nd["status"],
                progress_pct=nd["progress_pct"],
                estimated_hours=nd["estimated_hours"],
                target_score_checkpoint=nd["target_score_checkpoint"],
                lessons_count=nd["lessons_count"],
                completed_lessons=nd["completed_lessons"]
            )
            db.add(node)

        # Create Placement Attempt
        placement = models.PlacementAttempt(
            user_id=student.id,
            test_type="full",
            estimated_score=575,
            listening_score=280,
            reading_score=295,
            listening_pct=42.0,
            reading_pct=76.0,
            grammar_pct=48.0,
            vocabulary_pct=62.0,
            speaking_pct=55.0,
            writing_pct=60.0,
            strengths_json=json.dumps(["Listening Part 1 (85%)", "Reading Part 5 Basic Grammar (74%)", "Office Vocabulary"]),
            weak_areas_json=json.dumps(["Listening Part 3 (38%)", "Word Form (41%)", "Reading Part 7 Inference (58%)"]),
            detailed_analysis_json=json.dumps({
                "part_1": {"accuracy": 85.0, "status": "Tốt"},
                "part_2": {"accuracy": 62.0, "status": "Trung bình"},
                "part_3": {"accuracy": 38.0, "status": "Cần cải thiện"},
                "part_4": {"accuracy": 42.0, "status": "Cần cải thiện"},
                "part_5": {"accuracy": 74.0, "status": "Tốt"},
                "part_6": {"accuracy": 69.0, "status": "Trung bình"},
                "part_7": {"accuracy": 58.0, "status": "Trung bình"}
            })
        )
        db.add(placement)

        # Add Notifications
        db.add(models.Notification(
            user_id=student.id,
            title="Chào mừng bạn đến với Nền tảng TOEIC AI!",
            message="Lộ trình cá nhân hóa của bạn đã sẵn sàng. Hãy bắt đầu với bài học đầu tiên hôm nay.",
            type="path"
        ))
        db.add(models.Notification(
            user_id=student.id,
            title="Lộ trình đã được tối ưu hóa",
            message="AI đã tăng trọng số kỹ năng Word Form lên 35% dựa trên kết quả bài kiểm tra gần nhất.",
            type="path"
        ))
        db.add(models.Notification(
            user_id=student.id,
            title="Nhắc nhở ôn tập Flashcards",
            message="Bạn có 15 thẻ từ vựng đến hạn lặp lại ngắt quãng (SRS) hôm nay.",
            type="review"
        ))

        # Add Achievements
        achievements_init = [
            ("streak_7", "Chuỗi 7 ngày học", "Học liên tục 7 ngày không gián đoạn", "Flame", True, 7, 7),
            ("questions_100", "Chiến binh 100 câu", "Hoàn thành 100 câu hỏi trắc nghiệm", "CheckCircle2", True, 100, 100),
            ("first_test", "Vượt qua thử thách", "Hoàn thành bài thi thử full test đầu tiên", "Trophy", True, 1, 1),
            ("vocab_500", "Kho từ vựng 500+", "Ghi nhớ và nắm vững 500 từ vựng TOEIC", "BookOpen", False, 280, 500),
            ("toeic_650", "Chinh phục mốc 650", "Đạt điểm thi thử từ 650 trở lên", "Target", False, 575, 650)
        ]
        for code, title, desc, icon, unlocked, prog, max_p in achievements_init:
            db.add(models.Achievement(
                user_id=student.id,
                code=code,
                title=title,
                description=desc,
                icon=icon,
                unlocked=unlocked,
                progress=prog,
                max_progress=max_p,
                unlocked_at=utc_now() if unlocked else None
            ))

        # Add Community Posts
        post1 = models.CommunityPost(
            user_id=student.id,
            author_name="Trần Quang Trường",
            author_avatar="",
            title="Kinh nghiệm tự luyện Part 3 & 4 tăng 120 điểm trong 1 tháng",
            content="Mọi người ơi, trước đây mình rất sợ Part 3 vì nghe không kịp. Bí quyết lớn nhất của mình là luôn đọc trước 3 câu hỏi và các từ khóa chính trước khi audio phát. Ai còn mẹo hay cùng chia sẻ nhé!",
            category="Mẹo thi",
            likes_count=24,
            comments_count=2
        )
        db.add(post1)
        db.flush()

        db.add(models.PostComment(
            post_id=post1.id,
            user_id=student.id,
            author_name="Linh Đan (TOEIC 850)",
            author_avatar="",
            content="Chuẩn luôn bạn ơi! Thêm nữa là nếu câu nào lỡ không nghe được thì bỏ qua ngay để đọc câu tiếp, đừng phân vân mất nhịp!"
        ))
        db.add(models.PostComment(
            post_id=post1.id,
            user_id=student.id,
            author_name="Hoàng Nam",
            author_avatar="",
            content="Cảm ơn bạn đã chia sẻ, mình áp dụng thấy cải thiện rõ rệt!"
        ))

        db.commit()
        print("Seed account created: student")

    admin = db.query(models.User).filter(models.User.email == "admin@toeicai.vn").first()
    if not admin:
        admin_pwd = _resolve_seed_password("SEED_ADMIN_PASSWORD")
        admin = models.User(
            email="admin@toeicai.vn",
            password_hash=hash_password(admin_pwd),
            full_name="Quản trị viên Hệ thống",
            avatar_url="",
            role="admin"
        )
        db.add(admin)
        db.commit()
        print("Seed account created: admin")

    vip = db.query(models.User).filter(models.User.email == "vip@toeicai.vn").first()
    if not vip:
        vip_pwd = _resolve_seed_password("SEED_VIP_PASSWORD")
        vip = models.User(
            email="vip@toeicai.vn",
            password_hash=hash_password(vip_pwd),
            full_name="Nguyễn Hoàng Nam",
            avatar_url="",
            role="vip"
        )
        db.add(vip)
        db.flush()
        vip_profile = models.UserProfile(
            user_id=vip.id,
            current_score=785,
            target_score=900,
            daily_minutes=60,
            today_minutes_completed=35,
            streak_days=18,
            onboarding_completed=True,
            placement_completed=True,
            cefr_level="C1"
        )
        db.add(vip_profile)
        db.commit()
        print("Seed account created: vip")

    # 2. Load & Cache Questions from local web_ready mock_tests if table is empty
    q_count = db.query(models.CachedQuestion).count()
    print(f"Current cached questions: {q_count}")
    if q_count < 50:
        mock_dir = WEB_READY_DIR / "mock_tests"
        if mock_dir.is_dir():
            loaded_q = 0
            for test_file in sorted(mock_dir.glob("*.json"))[:2]:
                try:
                    pkg = json.loads(test_file.read_text(encoding="utf-8"))
                    for q in pkg.get("questions", [])[:200]:
                        part_num = q.get("part", 1)
                        opts = q.get("options") or {}
                        cached_q = models.CachedQuestion(
                            id=q.get("id") or f"{test_file.stem}_{q.get('question_number', 1)}",
                            test_id=test_file.stem,
                            passage_id=q.get("passage_id"),
                            part=part_num,
                            section="listening" if part_num <= 4 else "reading",
                            question_number=q.get("question_number", 1),
                            question_text=q.get("question_text") or f"Question {q.get('question_number', 1)}",
                            option_a=opts.get("A") or q.get("option_a") or "",
                            option_b=opts.get("B") or q.get("option_b") or "",
                            option_c=opts.get("C") or q.get("option_c") or "",
                            option_d=opts.get("D") or q.get("option_d") or "",
                            correct_answer=q.get("correct_answer") or "A",
                            explanation_vi=q.get("explanation_vi") or q.get("explanation") or q.get("dich_nghia") or f"Đáp án đúng là {q.get('correct_answer') or 'A'}.",
                            explanation_en=q.get("explanation_en") or "",
                            audio_url=q.get("local_audio") or q.get("audio_url"),
                            image_url=q.get("local_image") or q.get("image_url"),
                            passage_text=q.get("passage_text"),
                            transcript=q.get("transcript"),
                            difficulty_level=q.get("difficulty_level", 2),
                            topic=q.get("topic") or "General Business",
                        )
                        db.merge(cached_q)
                        loaded_q += 1
                except Exception as exc:
                    print(f"Skipped local test seed {test_file.name}: {exc}")
            if loaded_q:
                db.commit()
                print(f"Cached {loaded_q} questions from local dataset.")

    # 3. Load & Cache Vocabulary from local vocabulary_bank.json if empty
    v_count = db.query(models.CachedVocab).count()
    print(f"Current cached vocabulary: {v_count}")
    if v_count < 50:
        vocab_file = WEB_READY_DIR / "vocabulary_bank.json"
        if vocab_file.is_file():
            try:
                raw_vocab = json.loads(vocab_file.read_text(encoding="utf-8"))
                items = raw_vocab if isinstance(raw_vocab, list) else raw_vocab.get("words", [])
                for idx, v in enumerate(items[:300]):
                    cached_v = models.CachedVocab(
                        id=v.get("id") or f"local_v_{idx}",
                        word=v.get("word") or "",
                        ipa=v.get("ipa") or "",
                        meaning=v.get("meaning") or "",
                        part_of_speech=v.get("part_of_speech") or "noun",
                        example=v.get("example") or "",
                        example_vi=v.get("example_vi") or "",
                        toeic_tip=v.get("toeic_tip") or "",
                        level=v.get("level") or "TOEIC 500",
                        category=v.get("category") or "Business",
                        audio_us=v.get("audio_us") or "",
                        audio_uk=v.get("audio_uk") or "",
                        image_url=v.get("image_url") or "",
                        synonyms_json=json.dumps(v.get("synonyms") or []),
                        antonyms_json=json.dumps(v.get("antonyms") or []),
                        collocations_json=json.dumps(v.get("collocations") or []),
                    )
                    db.merge(cached_v)
                db.commit()
                print("Vocabulary cached from local dataset.")
            except Exception as exc:
                print(f"Error loading local vocabulary: {exc}")

    # 6. Seed AI Review Questions
    ai_q_count = db.query(models.AIReviewQuestion).count()
    if ai_q_count < 3:
        sample_ai = [
            models.AIReviewQuestion(
                skill="Grammar",
                topic="Word Form",
                difficulty="Medium",
                question_text="Due to the unexpected storm, the flight has been _______ delayed until tomorrow morning.",
                option_a="temporary",
                option_b="temporarily",
                option_c="temporariness",
                option_d="temporal",
                correct_answer="B",
                explanation="Giữa trợ động từ 'has been' và phân từ quá khứ 'delayed' cần một trạng từ: 'temporarily delayed'.",
                status="ai_generated"
            ),
            models.AIReviewQuestion(
                skill="Listening",
                topic="Part 3 - Workplace Conversations",
                difficulty="Hard",
                question_text="What does the woman imply when she says, 'The printer on the fourth floor is out of paper again'?",
                option_a="She wants to buy new equipment.",
                option_b="The man should use another printer.",
                option_c="She is offering to restock the paper.",
                option_d="The maintenance staff is unavailable.",
                correct_answer="B",
                explanation="Câu nói ngụ ý máy in tầng 4 không dùng được, gợi ý đối phương nên chuyển sang máy khác ở tầng khác.",
                status="pending_review"
            ),
            models.AIReviewQuestion(
                skill="Reading",
                topic="Part 5 - Conjunctions & Prepositions",
                difficulty="Medium",
                question_text="_______ the high cost of raw materials, the manufacturer maintained reasonable prices for customers.",
                option_a="Despite",
                option_b="Although",
                option_c="Because",
                option_d="Even though",
                correct_answer="A",
                explanation="Trước cụm danh từ 'the high cost of raw materials' và mang nghĩa đối lập, cần dùng giới từ 'Despite'.",
                status="approved"
            )
        ]
        db.add_all(sample_ai)
        db.commit()
        print("Sample AI review items seeded.")

    db.close()
    print("Database initialized and seeded successfully!")

if __name__ == '__main__':
    seed_all()
