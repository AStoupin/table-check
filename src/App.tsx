/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Database, Copy, Check, Trash2, Code2, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export default function App() {
  const [tables, setTables] = useState<string>('');
  const [generatedScript, setGeneratedScript] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const generateScript = () => {
    const script = `DECLARE
  -- Configuration
  v_batch_size NUMBER := 1000000;
  
  -- Cursor to get tables from the control table
  CURSOR c_tables IS 
    SELECT table_name 
    FROM table_check;
    
  v_pk_col      VARCHAR2(128);
  v_min_id      NUMBER;
  v_max_id      NUMBER;
  v_curr_min    NUMBER;
  v_curr_max    NUMBER;
  v_count       NUMBER;
  v_sql         VARCHAR2(4000);
  v_has_pk      BOOLEAN;
  v_status      VARCHAR2(4000);
  v_found_cols  VARCHAR2(4000);
  
  -- Helper to append column names to the status string
  PROCEDURE append_col(p_list IN OUT VARCHAR2, p_col IN VARCHAR2) IS
  BEGIN
    IF p_list IS NULL THEN
      p_list := p_col;
    ELSIF INSTR(p_list, p_col) = 0 THEN -- Avoid duplicates if multiple batches find same col
      IF LENGTH(p_list) + LENGTH(p_col) + 2 <= 4000 THEN
        p_list := p_list || ', ' || p_col;
      END IF;
    END IF;
  END;
BEGIN
  DBMS_OUTPUT.PUT_LINE('--- Starting Column-Tracking Search for chr(0) ---');
  DBMS_OUTPUT.PUT_LINE('Source Table: table_check');
  DBMS_OUTPUT.PUT_LINE('--------------------------------------------------');

  FOR r_tab IN c_tables LOOP
    v_found_cols := NULL;
    v_status := 'NOT FOUND';
    DBMS_OUTPUT.PUT_LINE('Processing: ' || r_tab.table_name);
    
    BEGIN
      -- 1. Try to find a single-column numeric Primary Key
      BEGIN
        SELECT cols.column_name
        INTO v_pk_col
        FROM all_constraints cons
        JOIN all_cons_columns cols ON cons.constraint_name = cols.constraint_name AND cons.owner = cols.owner
        JOIN all_tab_columns tab ON cols.table_name = tab.table_name AND cols.column_name = tab.column_name AND cols.owner = tab.owner
        WHERE cons.table_name = r_tab.table_name
          AND cons.constraint_type = 'P'
          AND tab.data_type = 'NUMBER'
          AND ROWNUM = 1;
        
        v_has_pk := TRUE;
      EXCEPTION
        WHEN NO_DATA_FOUND THEN
          v_has_pk := FALSE;
      END;

      -- 2. Processing logic
      IF v_has_pk THEN
        EXECUTE IMMEDIATE 'SELECT MIN(' || v_pk_col || '), MAX(' || v_pk_col || ') FROM ' || r_tab.table_name
        INTO v_min_id, v_max_id;
        
        IF v_min_id IS NOT NULL THEN
          v_curr_min := v_min_id;
          WHILE v_curr_min <= v_max_id LOOP
            v_curr_max := v_curr_min + v_batch_size - 1;
            
            FOR col IN (
              SELECT column_name
              FROM all_tab_columns
              WHERE table_name = r_tab.table_name
                AND data_type IN ('VARCHAR2', 'CHAR', 'CLOB', 'NVARCHAR2', 'NCHAR')
            ) LOOP
              v_sql := 'SELECT COUNT(*) FROM ' || r_tab.table_name || 
                       ' WHERE ' || v_pk_col || ' BETWEEN :1 AND :2' ||
                       ' AND INSTR(' || col.column_name || ', chr(0)) > 0 AND ROWNUM = 1';
              
              EXECUTE IMMEDIATE v_sql INTO v_count USING v_curr_min, v_curr_max;
              IF v_count > 0 THEN
                append_col(v_found_cols, col.column_name);
              END IF;
            END LOOP;
            v_curr_min := v_curr_min + v_batch_size;
          END LOOP;
        END IF;
      ELSE
        -- Fallback for no PK
        FOR col IN (
          SELECT column_name
          FROM all_tab_columns
          WHERE table_name = r_tab.table_name
            AND data_type IN ('VARCHAR2', 'CHAR', 'CLOB', 'NVARCHAR2', 'NCHAR')
        ) LOOP
          v_sql := 'SELECT COUNT(*) FROM ' || r_tab.table_name || 
                   ' WHERE INSTR(' || col.column_name || ', chr(0)) > 0 AND ROWNUM = 1';
          
          EXECUTE IMMEDIATE v_sql INTO v_count;
          IF v_count > 0 THEN
            append_col(v_found_cols, col.column_name);
          END IF;
        END LOOP;
      END IF;

      -- 3. Update Status
      IF v_found_cols IS NOT NULL THEN
        v_status := 'FOUND IN COLS: ' || v_found_cols;
      END IF;
      
    EXCEPTION
      WHEN OTHERS THEN
        v_status := 'ERROR: ' || SUBSTR(SQLERRM, 1, 200);
    END;

    UPDATE table_check 
    SET table_status = v_status 
    WHERE table_name = r_tab.table_name;
    
    COMMIT;
    DBMS_OUTPUT.PUT_LINE('  Status: ' || v_status);
  END LOOP;

  DBMS_OUTPUT.PUT_LINE('--------------------------------------------------');
  DBMS_OUTPUT.PUT_LINE('Search Complete. Results saved to table_check.');
END;
/`;

    setGeneratedScript(script);
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generatedScript);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#E4E3E0] text-[#141414] font-sans p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <header className="mb-12 border-b border-[#141414] pb-6 flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-serif italic mb-2 flex items-center gap-3">
              <Database className="w-8 h-8" />
              Oracle Script Generator
            </h1>
            <p className="text-sm opacity-60 uppercase tracking-widest font-mono">
              Table-Driven Maintenance / chr(0) Finder
            </p>
          </div>
          <div className="text-right hidden md:block">
            <p className="font-mono text-xs opacity-40 uppercase">System Status: Ready</p>
            <p className="font-mono text-xs opacity-40 uppercase">v1.1.0</p>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Input Section */}
          <section className="lg:col-span-4 space-y-6">
            <div className="bg-white p-6 border border-[#141414] shadow-[4px_4px_0px_0px_rgba(20,20,20,1)]">
              <h2 className="font-serif italic text-lg uppercase tracking-tight mb-4">Workflow Setup</h2>
              
              <div className="space-y-6">
                <div className="p-3 bg-[#F9F9F8] border border-[#141414] font-mono text-[11px]">
                  <p className="mb-2 font-bold uppercase opacity-50">1. Create Control Table</p>
                  <pre className="whitespace-pre-wrap opacity-80">
{`CREATE TABLE table_check (
  table_name   VARCHAR2(128),
  table_status VARCHAR2(4000)
);`}
                  </pre>
                </div>

                <div className="p-3 bg-[#F9F9F8] border border-[#141414] font-mono text-[11px]">
                  <p className="mb-2 font-bold uppercase opacity-50">2. Populate Tables</p>
                  <pre className="whitespace-pre-wrap opacity-80">
{`INSERT INTO table_check (table_name) 
VALUES ('MY_TABLE_NAME');
COMMIT;`}
                  </pre>
                </div>

                <button
                  onClick={generateScript}
                  className="w-full py-3 bg-[#141414] text-[#E4E3E0] font-mono uppercase text-sm tracking-widest hover:bg-[#333] transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  <Code2 className="w-4 h-4" />
                  Generate Analysis Script
                </button>
              </div>
            </div>

            <div className="p-4 border border-dashed border-[#141414] opacity-60 flex gap-3">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <p className="text-[11px] leading-relaxed">
                The script will automatically iterate through all entries in <code className="bg-black/5 px-1">table_check</code> and update the <code className="bg-black/5 px-1">table_status</code> column.
              </p>
            </div>
          </section>

          {/* Output Section */}
          <section className="lg:col-span-8">
            <AnimatePresence mode="wait">
              {generatedScript ? (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="bg-[#141414] text-[#E4E3E0] h-full flex flex-col shadow-[8px_8px_0px_0px_rgba(228,227,224,1)] border border-[#141414]"
                >
                  <div className="p-4 border-b border-white/10 flex items-center justify-between bg-white/5">
                    <span className="font-mono text-xs uppercase tracking-widest opacity-50">
                      Final PL/SQL Script
                    </span>
                    <button
                      onClick={copyToClipboard}
                      className="flex items-center gap-2 px-3 py-1 border border-white/20 hover:bg-white/10 transition-colors text-xs font-mono uppercase"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy Script
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex-grow p-6 overflow-auto custom-scrollbar">
                    <pre className="font-mono text-sm leading-relaxed whitespace-pre-wrap">
                      {generatedScript}
                    </pre>
                  </div>
                </motion.div>
              ) : (
                <div className="h-full min-h-[400px] border-2 border-dashed border-[#141414]/20 flex flex-col items-center justify-center text-[#141414]/40 p-12 text-center">
                  <Database className="w-12 h-12 mb-4 opacity-20" />
                  <h3 className="font-serif italic text-xl mb-2">Ready to Generate</h3>
                  <p className="text-sm max-w-xs">
                    Click the button on the left to generate the table-driven analysis script.
                  </p>
                </div>
              )}
            </AnimatePresence>
          </section>
        </div>

        {/* Footer */}
        <footer className="mt-16 pt-8 border-t border-[#141414]/10 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="font-mono text-[10px] uppercase opacity-40">
            &copy; 2026 Database Maintenance Toolkit
          </p>
          <div className="flex gap-6">
            <span className="font-mono text-[10px] uppercase opacity-40">Table-Driven Mode</span>
            <span className="font-mono text-[10px] uppercase opacity-40">Oracle 12c+</span>
          </div>
        </footer>
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        .custom-scrollbar::-webkit-scrollbar {
          width: 8px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: rgba(255, 255, 255, 0.05);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.2);
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.3);
        }
      `}} />
    </div>
  );
}
