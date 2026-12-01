"""Avoid repeating passage text and question objects in practice responses."""


def compact_practice_payload(payload: dict) -> dict:
    texts: dict[str, int] = {}

    def encode(row: dict) -> dict:
        item = dict(row)
        for field in ("passage_text", "transcript"):
            value = item.get(field)
            if isinstance(value, str) and value:
                item[field] = texts.setdefault(value, len(texts))
        if "passages" in item:
            item["passages"] = [texts.setdefault(text, len(texts)) if text else text for text in item["passages"]]
        return item

    questions = payload["questions"]
    question_positions = {id(question): index for index, question in enumerate(questions)}
    encoded_questions = [encode(question) for question in questions]
    encoded_passages = []
    for passage in payload["passages"]:
        item = encode(passage)
        item["questions"] = [question_positions[id(question)] for question in passage["questions"]]
        encoded_passages.append(item)
    return {**payload, "questions": encoded_questions, "passages": encoded_passages, "passage_texts": list(texts)}
