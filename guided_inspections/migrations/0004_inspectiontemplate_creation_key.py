from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('guided_inspections', '0003_inspectionnotification_maintenance_request_and_more')]

    operations = [
        migrations.AddField(
            model_name='inspectiontemplate', name='creation_key',
            field=models.CharField(max_length=64, null=True, unique=True),
        ),
    ]
