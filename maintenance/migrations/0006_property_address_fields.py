from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('maintenance', '0005_inspectionappointment_creation_key')]

    operations = [
        migrations.AddField(
            model_name='property', name='display_name',
            field=models.CharField(blank=True, default='', max_length=160),
        ),
        migrations.AddField(
            model_name='property', name='state',
            field=models.CharField(blank=True, default='', max_length=2),
        ),
        migrations.AddField(
            model_name='property', name='postal_code',
            field=models.CharField(blank=True, default='', max_length=10),
        ),
    ]
