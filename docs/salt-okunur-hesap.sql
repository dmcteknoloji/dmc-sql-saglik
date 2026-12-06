/* ============================================================================
   DMC SQL Saglik - salt-okunur SQL hesabi (mcp_readonly)
   ----------------------------------------------------------------------------
   Calistiran: sysadmin ya da securityadmin yetkili hesap, SSMS'te.
   Hesap hicbir sey yazamaz/degistiremez, yalniz teshis (DMV) sorgulari calisir.
   Parolayi dosyaya kalici YAZMAYIN: asagidaki @Parola degiskenine yazin,
   calistirin, sonra degeri silin.

   Verilen izinler (SQL Server surumune gore secilir):
     - SQL Server 2022 ve sonrasi : VIEW SERVER PERFORMANCE STATE
     - SQL Server 2019 ve oncesi  : VIEW SERVER STATE
     - msdb                       : kullanici + dbo.backupset SELECT (yedek durumu)
   ============================================================================ */

USE [master];
GO

IF SUSER_ID(N'mcp_readonly') IS NULL
BEGIN
    DECLARE @Parola NVARCHAR(128) = N'';   -- BURAYA guclu parola yazin (en az 14 karakter), calistirdiktan sonra silin (parola-kapisi: sahte)
    IF LEN(@Parola) < 14
        THROW 50001, N'Once @Parola degiskenine en az 14 karakterli guclu bir parola yazin.', 1;
    DECLARE @olustur NVARCHAR(MAX) = N'CREATE LOGIN [mcp_readonly] WITH PASSWORD = ' + QUOTENAME(@Parola, '''') + N', CHECK_POLICY = ON;';   -- parola-kapisi: sahte
    EXEC (@olustur);
END
GO

-- Sunucu izni: izin adi surume gore degisir. EXEC ile verilir; SQL 2019 ve oncesi
-- VIEW SERVER PERFORMANCE STATE sozdizimini tanimadigi icin dogrudan GRANT yazilamaz.
DECLARE @anaSurum INT = CONVERT(INT, PARSENAME(CONVERT(VARCHAR(32), SERVERPROPERTY('ProductVersion')), 4));
IF @anaSurum >= 16
    EXEC (N'GRANT VIEW SERVER PERFORMANCE STATE TO [mcp_readonly];');
ELSE
    EXEC (N'GRANT VIEW SERVER STATE TO [mcp_readonly];');
GO

-- msdb: yedek_durumu araci ve Hizli Tarama / karnedeki yedek kontrolu icin.
USE [msdb];
GO
IF DATABASE_PRINCIPAL_ID(N'mcp_readonly') IS NULL
    CREATE USER [mcp_readonly] FOR LOGIN [mcp_readonly];
GRANT SELECT ON OBJECT::dbo.backupset TO [mcp_readonly];
GO

/* ----------------------------------------------------------------------------
   Istege bagli: tablo adlarinin gorunmesi.
   eksik_indexler ve eksik_index_create, tablo adini OBJECT_NAME ile cozer.
   Hesabin o veritabaninda kullanicisi yoksa tablo adi bos gelir (olculdu).
   Izlemek istediginiz her veritabani icin:

   USE [VERITABANI];
   CREATE USER [mcp_readonly] FOR LOGIN [mcp_readonly];
   ---------------------------------------------------------------------------- */

/* Dogrulama (mcp_readonly ile baglanip):
   SELECT TOP 1 * FROM sys.dm_os_sys_info;      -- calismali
   CREATE TABLE dbo._test (x INT);              -- izin reddi almalisiniz
*/
