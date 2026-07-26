from django.db import migrations


class Migration(migrations.Migration):
    """
    Drops a leftover Postgres trigger on road_damages left over from the
    database's original (pre-Django) SQL schema. It called a shared
    update_updated_at_column() function that unconditionally sets
    NEW.updated_at -- but this table's actual last-updated column is
    RoadDamage.updated_date (auto_now=True, already handled by Django on
    every save()), so the trigger just errored on any UPDATE with
    'record "new" has no field "updated_at"'. Nothing ever updated a
    RoadDamage row after creation until now, so it sat dormant.
    """

    dependencies = [
        ('api', '0009_roaddamage_project'),
    ]

    operations = [
        migrations.RunSQL(
            sql="DROP TRIGGER IF EXISTS update_damages_updated_date ON road_damages;",
            reverse_sql=(
                "CREATE TRIGGER update_damages_updated_date "
                "BEFORE UPDATE ON road_damages "
                "FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();"
            ),
        ),
    ]
