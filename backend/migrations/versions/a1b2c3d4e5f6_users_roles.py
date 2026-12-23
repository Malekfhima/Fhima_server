"""roles et comptes (admin / lecture seule)

Revision ID: a1b2c3d4e5f6
Revises: 751f292447d8
Create Date: 2026-12-23 15:00:00.000000

Les comptes existants deviennent administrateurs.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, None] = '751f292447d8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column('role', sa.String(length=16), nullable=False, server_default='admin')
        )
        batch_op.add_column(
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1')
        )
    # Les comptes déjà présents deviennent administrateurs.
    op.execute(sa.text("UPDATE users SET role = 'admin', is_active = 1"))


def downgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('is_active')
        batch_op.drop_column('role')
