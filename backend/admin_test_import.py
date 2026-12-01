from fastapi import HTTPException


def normalize_test_content(content: object, test_id: str, test_type: str) -> tuple[list, list]:
    def invalid(message: str):
        raise HTTPException(status_code=400, detail=message)

    if not isinstance(content, dict):
        invalid("Nội dung đề phải là một object JSON.")
    questions = content.get("questions")
    passages = content.get("passages", [])
    if not isinstance(questions, list) or not 1 <= len(questions) <= 200:
        invalid("Tệp đề phải có từ 1 đến 200 câu trong mảng questions.")
    if not isinstance(passages, list) or len(passages) > 200:
        invalid("passages phải là một mảng có tối đa 200 đoạn.")
    passage_ids = set()
    for passage in passages:
        if not isinstance(passage, dict) or type(passage.get("id")) not in (int, str) or not str(passage["id"]).strip():
            invalid("Mỗi đoạn trong passages cần có id.")
        if passage["id"] in passage_ids:
            invalid("ID đoạn văn hoặc đoạn nghe bị trùng.")
        passage_ids.add(passage["id"])

    numbers = set()
    normalized = []
    for index, question in enumerate(questions, 1):
        if not isinstance(question, dict):
            invalid(f"Dòng câu hỏi {index} phải là một object.")
        number = question.get("question_number", index)
        part = question.get("part")
        if type(number) is not int or not 1 <= number <= 200 or number in numbers:
            invalid(f"Dòng {index} có số câu không hợp lệ hoặc bị trùng.")
        if type(part) is not int or not 1 <= part <= 7:
            invalid(f"Câu {number} cần Part từ 1 đến 7.")
        if (test_type == "reading" and part < 5) or (test_type == "listening" and part > 4):
            invalid(f"Part {part} của câu {number} không phù hợp với loại đề đã chọn.")
        options = question.get("options") or {}
        if not isinstance(options, dict):
            invalid(f"options của câu {number} phải là object theo chữ cái.")
        letters = "ABC" if part == 2 else "ABCD"
        choices = {letter: options.get(letter) or question.get(f"option_{letter.lower()}") for letter in letters}
        if any(not isinstance(text, str) or not text.strip() for text in choices.values()):
            invalid(f"Câu {number} cần đủ phương án {', '.join(letters)}.")
        answer = question.get("correct_answer") or question.get("answer")
        if not isinstance(answer, str) or answer.strip().upper() not in choices:
            invalid(f"Câu {number} có đáp án đúng không hợp lệ.")
        passage_id = question.get("passage_id")
        if passage_id is not None and (type(passage_id) not in (int, str) or passage_id not in passage_ids):
            invalid(f"Câu {number} trỏ tới đoạn không có trong passages.")
        prompt = question.get("question_text") or question.get("question") or ""
        if not isinstance(prompt, str) or (part >= 3 and not prompt.strip()):
            invalid(f"Câu {number} cần nội dung question_text.")
        numbers.add(number)
        normalized.append({
            **question, "id": f"{test_id}-q{number}", "question_number": number,
            "question_text": prompt, "options": choices, "correct_answer": answer.strip().upper(),
        })
    return normalized, passages
