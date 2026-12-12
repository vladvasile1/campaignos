import math


def valid_count(value):
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        and value >= 0
    )


def calculate_creator_metrics(posts):
    rows = [
        post.get("post_data", post)
        for post in posts
    ]

    result = {}

    for source, target in (
        ("views", "avg_views"),
        ("likes", "avg_likes"),
        ("comments_count", "avg_comments"),
        ("shares", "avg_shares"),
    ):
        values = [
            row[source]
            for row in rows
            if valid_count(row.get(source))
        ]

        result[target] = (
            round(sum(values) / len(values), 2)
            if values
            else None
        )

    eligible = [
        row
        for row in rows
        if (
            valid_count(row.get("views"))
            and row["views"] > 0
            and valid_count(row.get("likes"))
            and valid_count(row.get("comments_count"))
        )
    ]

    if eligible:
        interactions = sum(
            row["likes"] + row["comments_count"]
            for row in eligible
        )
        views = sum(row["views"] for row in eligible)

        result["engagement_rate"] = round(
            100 * interactions / views,
            2,
        )
    else:
        result["engagement_rate"] = None

    return result