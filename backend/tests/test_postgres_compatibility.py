import pytest
from sqlalchemy.schema import CreateTable
from sqlalchemy.dialects import postgresql
import models


def test_schema_ddl_compatible_with_postgresql():
    """Verify that all ORM model tables compile valid PostgreSQL DDL without errors."""
    dialect = postgresql.dialect()
    assert len(models.Base.metadata.tables) > 0
    for name, table in models.Base.metadata.tables.items():
        stmt = CreateTable(table)
        compiled_ddl = str(stmt.compile(dialect=dialect))
        assert f"CREATE TABLE {name}" in compiled_ddl or len(compiled_ddl) > 10
