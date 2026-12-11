interface ValidationResult {
    valid: boolean;
    cleanSql?: string;
    error?: string;
}

export function validateGeneratedSql(sql: string, strictToSys: boolean = true): ValidationResult {
    let cleanSql = sql
        .replace(/```sql/gi, "")
        .replace(/```/g, "")
        .trim();

    if (cleanSql.endsWith(";")) {
        cleanSql = cleanSql.slice(0, -1).trim();
    }

    const lowerSql = cleanSql.toLowerCase();

    if (!lowerSql.startsWith("select") && !lowerSql.startsWith("with")) {
        return {
            valid: false,
            error: "SQL Validation Rejected: Query must start with SELECT or WITH.",
        };
    }

    const forbiddenKeywords = [
        "insert ", "update ", "delete ", "drop ", "alter ", "truncate ",
        "create ", "grant ", "revoke ", "exec ", "execute "
    ];
    for (const forbidden of forbiddenKeywords) {
        if (lowerSql.includes(forbidden)) {
            return {
                valid: false,
                error: `SQL Validation Rejected: Query contains forbidden keyword '${forbidden.trim()}'.`,
            };
        }
    }

    if (strictToSys) {
        const systemSources = [
            "information_schema",
            "pg_catalog",
            "pg_tables",
            "pg_stat_user_tables",
            "pg_stat_all_tables",
            "pg_class",
            "pg_namespace",
            "pg_attribute",
            "pg_constraint",
            "pg_indexes",
            "pg_size_pretty",
            "pg_total_relation_size",
            "pg_relation_size"
        ];

        const hasSystemSource = systemSources.some((source) => lowerSql.includes(source));
        if (!hasSystemSource) {
            return {
                valid: false,
                error: "SQL Validation Rejected: Query does not reference a valid PostgreSQL system metadata source (information_schema or pg_catalog).",
            };
        }
    }

    return {
        valid: true,
        cleanSql,
    };
}